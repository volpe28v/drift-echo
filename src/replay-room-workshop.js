// The furniture of the timber garage: a joiner's workshop in the last sun of the day. `kit` is what replay-garage.js
// builds with; each part below stands along one wall, or hangs in the room.

// Where the light of the evening comes in, along the wall of the door: [from, low, to, high], and into how many panes
// each opening is divided. The door is rolled half up.
function replayWorkshopOpenings(long) {
  const aside = Math.max(7.7, long * .28);
  return [
    { gate: [-5, 0, 5, 4.9], panes: [1, 1] },
    { gate: [-aside - 1.8, 3.7, -aside + 1.8, 8.9], panes: [3, 4] },
    { gate: [aside - 1.8, 3.7, aside + 1.8, 8.9], panes: [3, 4] },
  ];
}

function furnishReplayWorkshopDoor(kit) {
  const { face, box, tube, torus, loft, shadow, solid, shade, sticker, collection, h, style, wallBeams } = kit, L = face('bike'), openings = replayWorkshopOpenings(L);
  const oak = { group: 'oak', k: 5 }, iron = { gloss: .4 }, steel = { group: 'steel', gloss: .85 };
  // Slats of the rolled door over the opening, its rails, and the drum it winds on.
  for (let y = 5.14, i = 0; y < h - 1.5; y += .46, i++) box(0, y, .24 + (i % 2) * .02, 10.1, .43, .1, '#34423a', { gloss: .25, split: 2.6, back: false });
  // The name is painted across them, and two more under it.
  sticker('doorSmile', 0, 7.5, .33, 6.4, 0, 3);
  // They keep clear of the bicycle that stands before the door.
  sticker('stickMrdOrange', -3.4, 6, .33, 2.2);
  sticker('stickZero', -1, 6, .33, 1.8);
  box(0, 4.88, .24, 10.1, .14, .2, '#1d211f', iron);
  box(0, 4.98, .36, 1, .1, .16, '#8d6b43', steel);
  for (const k of [-5.12, 5.12]) box(k, h / 2, .22, .3, h, .44, '#2a2620', { split: 2.6 });
  box(0, h - 1, .6, 10.8, 1.2, 1.1, '#ffffff', { ...oak, along: true, split: 2.6 });
  // Two tall windows, with a deep sill for the small cars that were made here.
  for (const { gate: [from, low, to, high], panes } of openings.slice(1)) {
    const mid = (from + to) / 2, wide = to - from, tall = high - low;
    for (const x of [from - .14, to + .14]) box(x, low + tall / 2, .1, .3, tall + .5, .36, '#ffffff', { ...oak, split: 1.8 });
    for (const y of [low - .12, high + .14]) box(mid, y, .1, wide + .5, .28, .36, '#ffffff', { ...oak, along: true, split: 1.8 });
    for (let i = 1; i < panes[0]; i++) box(from + wide * i / panes[0], low + tall / 2, 0, .1, tall, .12, '#3a2a1c');
    for (let i = 1; i < panes[1]; i++) box(mid, low + tall * i / panes[1], 0, wide, .1, .12, '#3a2a1c');
    box(mid, low - .2, .55, wide + .9, .14, 1.1, '#ffffff', { ...oak, along: true, split: 1.6 });
    collection(from + .1, to - .1, low - .12, .6, 3);
  }
  wallBeams(L, [-L / 2 + .3, L / 2 - .3]);

  // A steel road bicycle stands in the light of the door and throws its shadow across the floor.
  const x = 2.1, z = 3, R = 1.5, paint = { gloss: .9, seg: 7, cap: false }, spot = ([a, b, c = 0]) => [x + a, b, z + c];
  const rod = (a, b, r0, color, look) => tube(spot(a), spot(b), r0, color, look);
  const rear = [-2.2, R], front = [2.25, R], crank = [-.32, 1.22], seat = [-.98, 3.5], top = [1.42, 3.62], low = [1.58, 3.02];
  for (const [a] of [rear, front]) {
    torus(spot([a, R]), R - .06, .075, '#2a2521', { gloss: .1, seg: 30, ring: 4 });
    torus(spot([a, R]), R - .17, .045, '#c9c7bf', { ...steel, seg: 30 });
    rod([a, R, -.24], [a, R, .24], .09, '#b8b8b2', { ...steel, seg: 8 });
    for (let i = 0; i < 20; i++) {
      const turn = i * Math.PI / 10;
      rod([a + Math.cos(turn + .5) * .08, R + Math.sin(turn + .5) * .08, i % 2 ? .13 : -.13], [a + Math.cos(turn) * 1.32, R + Math.sin(turn) * 1.32], .009, '#c4c4be', { ...steel, seg: 3 });
      shade(...spot([a + Math.cos(turn) * (R - .08), R + Math.sin(turn) * (R - .08)]), .42, .42, .14);
    }
    shadow(x + a, z, .9, .4, .8);
  }
  for (const [a, b, r0] of [[crank, seat, .075], [seat, top, .065], [crank, low, .08]]) {
    rod(a, b, r0, style.tank, paint);
    for (let i = 0; i < 6; i++) shade(...spot([a[0] + (b[0] - a[0]) * (i + .5) / 6, a[1] + (b[1] - a[1]) * (i + .5) / 6]), .4, .4, .16);
  }
  rod([1.36, 3.82], [1.62, 2.9], .085, style.tank, paint);
  for (const s of [-1, 1]) {
    rod([...rear, s * .16], [...seat, s * .06], .04, style.tank, paint);
    rod([...rear, s * .16], [...crank, s * .08], .045, style.tank, paint);
    rod([1.64, 2.9, s * .08], [1.86, 2.2, s * .17], .05, style.tank, paint);
    rod([1.86, 2.2, s * .17], [...front, s * .17], .04, '#c9c7bf', { ...steel, seg: 6 });
    // Drops, bound in leather.
    const bar = [[1.72, 4.02, 0], [1.72, 4.02, s * .82], [2.2, 3.98, s * .92], [2.42, 3.72, s * .94], [2.28, 3.42, s * .94], [1.8, 3.36, s * .94]];
    for (let i = 0; i + 1 < bar.length; i++) rod(bar[i], bar[i + 1], i ? .06 : .042, i ? style.leather : '#c9c7bf', i ? { gloss: .3, seg: 6 } : { ...steel, seg: 6 });
    rod([crank[0], crank[1], s * .1], [crank[0] + s * .55, crank[1] - s * .5, s * .3], .04, '#c9c7bf', { ...steel, seg: 5 });
    box(x + crank[0] + s * .57, crank[1] - s * .52, z + s * .46, .34, .07, .3, '#26241f', iron);
  }
  rod([1.36, 3.8], [1.34, 4.06], .05, '#c9c7bf', { ...steel, seg: 6 });
  rod([1.34, 4.04], [1.74, 4.02], .05, '#c9c7bf', { ...steel, seg: 6 });
  rod(seat, [-1.12, 3.98], .045, '#c9c7bf', { ...steel, seg: 6 });
  loft(z, [[-1.72, 4.12, .02, .05], [-1.66, 4.12, .09, .3], [-1.4, 4.1, .1, .33], [-1, 4.07, .08, .16], [-.6, 4.06, .07, .09], [-.52, 4.05, .02, .03]].map(([a, ...rest]) => [x + a, ...rest]), style.leather, { group: 'leather', gloss: .6 });
  torus(spot([...crank, .14]), .42, .03, '#c9c7bf', { ...steel, seg: 20 });
  for (const s of [-1, 1]) rod([crank[0], crank[1] + s * .41, .14], [rear[0], rear[1] + s * .16, .14], .018, '#4a4640', { ...steel, seg: 3 });
  rod([-.6, 1.2, .1], [-.95, .03, .62], .035, '#c9c7bf', { ...steel, seg: 5 });
  solid(x - .1, 4.07, z, .5, .1, .5);
}

// A bench of thick timber on legs, and over it the tools of a joiner, each in its place.
function furnishReplayWorkshopBench(kit) {
  const { face, box, tube, tri, soft, torus, solid, shadow, collection, books, addToy, cruiser, bulb, sticker, h, K, r, style, wallBeams } = kit, L = face('front');
  const oak = { group: 'oak', k: 5 }, pine = { group: 'pine', k: 5 }, steel = { group: 'steel', gloss: .8 }, wide = Math.min(13, L * .58), mid = -L * .07, left = mid - wide / 2, top = 3.95;
  solid(mid, top - .25, 1.6, wide, .5, 2.9);
  solid(mid, .95, 1.5, wide - 1, .2, 2.2);
  box(mid, top - .24, 1.62, wide, .48, 2.9, '#ffffff', { ...pine, along: true, split: 1.5 });
  box(mid, .95, 1.5, wide - .8, .2, 2.2, '#ffffff', { ...pine, along: true, split: 2 });
  for (const x of [left + .7, mid + wide / 2 - .7]) for (const z of [.5, 2.6]) { solid(x, 1.75, z, .56, 3.5, .56); box(x, 1.75, z, .56, 3.5, .56, '#ffffff', { ...pine, split: 1.2 }); shadow(x, z, 1, 1, .8); }
  box(mid, 3.1, 2.6, wide - 1.6, .5, .2, '#ffffff', { ...pine, along: true, split: 1.8 });
  // A chest of drawers under one end, and boxes and a few offcuts on the shelf.
  const chest = mid + wide * .22;
  solid(chest, 2.1, 1.5, 3.4, 2.1, 2);
  box(chest, 2.1, 1.5, 3.4, 2.1, 2, '#ffffff', { ...oak, split: 1.4 });
  for (let i = 0; i < 3; i++) {
    box(chest, 1.45 + i * .66, 2.53, 3.2, .58, .08, '#ffffff', { ...pine, along: true, back: false, split: 1.6 });
    for (const k of [-.9, .9]) tube([chest + k, 1.45 + i * .66, 2.56], [chest + k, 1.45 + i * .66, 2.72], .09, '#a07a48', { ...steel, seg: 8 });
  }
  ['stickMrdOrange', 'stickMrd'].forEach((name, i) => sticker(name, chest, 1.45 + i * .66, 2.58, 1.45));
  // A plate of enamel hangs in the shade under the bench, between the offcuts and the drawers.
  const from = left + 3.9, to = chest - 1.8;
  if (to - from > 1.7) sticker('stickBall', (from + to) / 2, 2.3, .12, 1.4);
  for (let i = 0; i < 5; i++) box(left + 2.3 + (i % 3) * .1, 1.14 + i * .17, 1.5, 2.6 - i * .2, .15, .6 + (i % 2) * .4, '#ffffff', { ...(i % 2 ? oak : pine), along: true });
  // The vise at the end: a jaw of beech on a screw of steel.
  const vise = left + 1.5;
  box(vise, 3.5, 3.42, 1.7, 1.1, .36, '#927050', { gloss: .3 });
  tube([vise, 3.35, 3.05], [vise, 3.35, 3.95], .12, '#9a9b96', { ...steel, seg: 9 });
  tube([vise - .62, 3.35, 3.86], [vise + .62, 3.35, 3.86], .06, '#927050', { gloss: .4, seg: 6 });
  // On it lie a plane with the shavings it made, a mallet, and a car half carved out of a block.
  const plane = mid - wide * .12;
  box(plane, top + .06, 2.1, 3.4, .12, .8, '#d1a066', { gloss: .15 });
  box(plane + .5, top + .25, 2.1, 1.1, .26, .34, '#8a5a30', { gloss: .5 });
  soft(plane + .8, top + .52, 2.1, .18, .4, .16, .07, '#5c3218', { gloss: .6 });
  tube([plane + .2, top + .36, 2.1], [plane + .2, top + .54, 2.1], .1, '#5c3218', { gloss: .6 });
  box(plane + .5, top + .48, 2.1, .06, .34, .24, '#b4b5b0', steel);
  for (let i = 0; i < 12; i++) torus([plane - 1.9 + r() * 3.4, top + .08 + r() * .05, 1.4 + r() * 1.5], .07 + r() * .06, .022, '#e0b67c', { seg: 6, axis: i % 3 });
  addToy('corvette', mid + wide * .1, top + .02, 2, 1.25 / K, '#c08d52', -.5);
  const mallet = mid + wide * .27;
  tube([mallet, top + .14, 1.3], [mallet + 1, top + .14, 2.1], .07, '#927050', { gloss: .3, seg: 7 });
  box(mallet, top + .2, 1.25, .6, .4, .4, '#8a5a30', { gloss: .3 });
  for (let i = 0; i < 3; i++) tube([mid + wide * .4 + i * .42, top, .8], [mid + wide * .4 + i * .42, top + .62 - i * .1, .8], .17, ['#a3b0a6', '#7a4a2c', '#c9b48a'][i], { gloss: .7, seg: 12 });
  // The tools on the wall hang from a board: saws, then chisels by their width, then clamps.
  box(mid, 5.85, .1, wide * .98, 2.7, .1, '#ffffff', { ...oak, along: true, split: 1.4, back: false });
  for (let i = 0; i < 3; i++) {
    const x = left + .7 + i * 1.5, y = 6.75, long = 2.1 - i * .25;
    // A blade narrows away from its handle.
    const blade = [[x - .36, y - .3, .22], [x + .36, y - .3, .22], [x + .16, y - .3 - long, .22], [x - .36, y - .3 - long, .22]];
    for (const part of [[0, 1, 2], [0, 2, 3]]) tri('steel', part.map(k => blade[k]), [[0, 0, 1]], part.map(k => [blade[k][0], blade[k][1]]), [.62, .63, .62], .7);
    torus([x, y + .02, .24], .28, .1, '#6f4022', { gloss: .5, seg: 12, ring: 4 });
  }
  const chisels = left + 5.1;
  box(chisels + 1.3, 6.35, .3, 3.2, .14, .34, '#ffffff', pine);
  for (let i = 0; i < 8; i++) {
    const x = chisels + i * .38, w = .07 + i * .017;
    tube([x, 6.4, .3], [x, 7, .3], .085, i % 2 ? '#927050' : '#7a4a2c', { gloss: .5, r1: .1, seg: 7 });
    box(x, 5.75, .3, w, 1.1 - i * .04, .035, '#b4b5b0', { ...steel, back: false });
  }
  for (let x = chisels + 3.7, i = 0; x < mid + wide / 2 - .5; x += .85, i++) {
    tube([x, 4.75, .32], [x, 7, .32], .045, '#77787a', { ...steel, seg: 4 });
    for (const y of [6.8, 5.5 - (i % 2) * .3]) box(x, y, .5, .13, .15, .55, '#8a3020', { gloss: .4 });
    tube([x, 5.5 - (i % 2) * .3, .74], [x, 4.95 - (i % 2) * .3, .74], .07, '#927050', { gloss: .3, seg: 6 });
  }
  // A shelf over them, with small cars and the books on how it is done.
  solid(mid, 7.6, .65, wide, .16, 1.2);
  box(mid, 7.6, .65, wide, .16, 1.2, '#ffffff', { ...pine, along: true, split: 1.6 });
  for (const k of [-.4, 0, .4]) box(mid + wide * k, 7.3, .5, .14, .5, .8, '#ffffff', oak);
  collection(left + .4, left + wide * .55, 7.68, .72, 6);
  books(left + wide * .6, 7.68, .6, 14, 1.2, 1);
  // The board stands by the end of the bench, with timber for what comes next in the corner beyond.
  cruiser(mid + wide / 2 + 1.35);
  for (let i = 0; i < 7; i++) {
    const x = L / 2 - .9 - (i % 4) * .52, tall = 7.4 + r() * 2, z = .35 + (i >> 2) * .4;
    kit.leaning({ angle: -.045, y: 0, z }, () => box(x, tall / 2, z, .3 + r() * .22, tall, .14 + r() * .1, '#ffffff', { ...(i % 3 ? pine : oak), split: 2.4 }));
  }
  solid(L / 2 - 1.7, 4, .5, 2.2, 8, .7);
  bulb(mid, 2.3, 2.6, true);
  wallBeams(L, [-L / 2 + .3, L / 2 - .3]);
}

// Behind the car hangs a canoe, with its paddles by it.
function furnishReplayWorkshopCar(kit) {
  const { face, loft, tube, box, solid, sticker, h, wallBeams } = kit, L = face('car'), oak = { group: 'oak', k: 5 }, long = Math.min(18, L * .8), y = 7.7, z = 1.65;
  const hull = [[-1, .62, .03, .02], [-.97, .56, .3, .07], [-.85, .3, .52, .32], [-.6, .08, .66, .72], [-.3, 0, .7, .98], [0, 0, .7, 1.04]];
  const rings = [...hull, ...hull.slice(0, -1).reverse().map(([a, ...rest]) => [-a, ...rest])].map(([a, up, tall, deep]) => [a * long / 2, y + up, tall, deep]);
  loft(z, rings, '#5a2a20', { gloss: .6, seg: 14 });
  // Its rim of pale ash runs along both sides, up to the two ends.
  for (const s of [-1, 1]) for (let i = 1; i + 2 < rings.length; i++) {
    const [a, b] = [rings[i], rings[i + 1]], on = ([x, up, tall, deep]) => [x, up + tall * .55, z + s * (deep * .86 + .03)];
    tube(on(a), on(b), .075, '#c99a5c', { gloss: .5, seg: 5, cap: false });
  }
  for (const k of [-.56, .56]) {
    const x = k * long / 2;
    box(x, y - .85, 1.3, .3, .24, 2.6, '#ffffff', { ...oak, split: 1.4 });
    box(x, y - .2, .22, .4, 2, .3, '#ffffff', oak);
    tube([x, y - 2.1, .3], [x, y - .95, 1.9], .12, '#5a3a22', { group: 'oak', seg: 4, cap: false });
  }
  solid(0, y, z, long * .8, 1.2, 1.7);
  // Two plates of enamel on the boards under it, over the bonnet of the car.
  sticker('stickHrd', -3.3, 5.5, .12, 2.2);
  if (L / 2 > 10.5) sticker('stickMrd', -7.2, 5.6, .12, 2.8);
  for (const k of [-1, 1]) {
    const x = k * (L / 2 - 1.7);
    tube([x, 1.9, .5], [x + k * .1, 6.4, .3], .09, '#c08d52', { gloss: .5, seg: 7 });
    loft(.55, [[-.34, 1.1, .02, .02], [-.27, 1.1, .7, .06], [0, 1.1, .95, .09], [.27, 1.1, .7, .06], [.34, 1.1, .02, .02]].map(([a, ...rest]) => [x + a, ...rest]), '#c08d52', { gloss: .5 });
  }
  wallBeams(L, [-L / 2 + .3, L / 2 - .3]);
}

// The place to sit: an old club sofa with rolled arms and a buttoned back, on the same ground as the other room's.
function furnishReplayWorkshopSofa(kit, x, table) {
  const { box, soft, tube, solid, shadow, halo, art, tri, style } = kit, hide = { gloss: .6, n: 4, group: 'leather' }, roll = { gloss: .6, group: 'leather', seg: 14, cap: false };
  solid(x, 1.4, 2.5, 8.8, 1.7, 3.8);
  solid(x, 2.4, .95, 8.8, 2.6, 1);
  for (const k of [-1, 1]) solid(x + k * 4.4, 1.9, 2.5, .8, 2, 3.8);
  for (const a of [-4.3, 4.3]) for (const b of [.8, 4.1]) tube([x + a, 0, b], [x + a, .45, b], .13, '#2e1a0f', { r1: .2, gloss: .5 });
  soft(x, 1.05, 2.45, 9.1, 1.25, 3.7, .16, style.deep, hide);
  for (const k of [-1, 0, 1]) soft(x + k * 2.66, 1.98, 2.75, 2.62, .76, 3.2, .24, style.leather, hide);
  soft(x, 2.7, .95, 8.2, 2.1, .8, .3, style.leather, hide);
  tube([x - 4.75, 3.72, .78], [x + 4.75, 3.72, .78], .46, style.leather, roll);
  for (const k of [-1, 1]) {
    soft(x + k * 4.45, 1.75, 2.45, .7, 2.2, 3.6, .16, style.deep, hide);
    tube([x + k * 4.55, 2.95, .8], [x + k * 4.55, 2.95, 4.2], .5, style.leather, roll);
    // The hide is gathered to a rosette at the front of each arm.
    tube([x + k * 4.55, 2.95, 4.2], [x + k * 4.55, 2.95, 4.28], .5, style.deep, { gloss: .5, r1: .4, seg: 14 });
    tube([x + k * 4.55, 2.95, 4.28], [x + k * 4.55, 2.95, 4.32], .1, '#23120a', { gloss: .5, seg: 8 });
  }
  // The buttons that draw the hide in, in rows set off against each other.
  for (let row = 0; row < 3; row++) for (let i = 0; i < 9 - row % 2; i++) tube([x - 3.6 + (i + row % 2 * .5) * .9, 2.62 + row * .42, 1.33], [x - 3.6 + (i + row % 2 * .5) * .9, 2.62 + row * .42, 1.39], .075, '#23120a', { gloss: .5, seg: 6 });
  soft(x - 3.1, 2.95, 2.1, 1.7, 1.5, .55, .25, '#5c2f26', { n: 4 });
  // A length of trunk serves as a table, its bark still on.
  if (table) {
    const t = x + 6.3, up = 2.05, [u0, v0, u1, v1] = art.rings;
    solid(t, up / 2, 2.4, 1.6, up, 1.6);
    shadow(t, 2.4, 2.6, 2.6, .9);
    tube([t, 0, 2.4], [t, up, 2.4], 1.02, '#a39a8c', { group: 'oak', r1: .94, seg: 18, cap: false });
    const rim = i => [Math.cos(i / 9 * Math.PI) * .95, Math.sin(i / 9 * Math.PI) * .95];
    for (let i = 0; i < 18; i++) {
      const ends = [[0, 0], rim(i), rim(i + 1)];
      tri('art', ends.map(([a, b]) => [t + a, up, 2.4 + b]), [[0, 1, 0]], ends.map(([a, b]) => [(u0 + u1) / 2 + a * (u1 - u0) / 1.95, (v0 + v1) / 2 + b * (v1 - v0) / 1.95]), [1, 1, 1], .2);
    }
    box(t - .25, up + .07, 2.2, .85, .13, 1.1, '#3a4a3c');
    box(t - .22, up + .19, 2.24, .75, .11, 1, '#a8895a');
    tube([t + .45, up, 2.8], [t + .45, up + .34, 2.8], .17, '#b5691f', { gloss: .9, seg: 10 });
  }
  // A lamp on three legs of turned wood.
  const l = x - 6.6;
  for (let i = 0; i < 3; i++) tube([l + Math.sin(i * 2.094) * .95, 0, 1.4 + Math.cos(i * 2.094) * .95], [l, 5.3, 1.4], .085, '#8a5a30', { gloss: .4, seg: 6 });
  tube([l, 5.1, 1.4], [l, 5.6, 1.4], .1, '#a07a48', { group: 'steel', gloss: .8 });
  tube([l, 5.5, 1.4], [l, 7, 1.4], 1.15, [1, .76, .46], { r1: .72, gloss: -1, seg: 20, cap: false });
  halo(l, 6.1, 1.4, 4.4, [.5, .28, .1]);
}

// An iron stove on a hearth of stone, with its wood stacked beside it and a guitar near enough to stay warm.
function furnishReplayWorkshopStove(kit, s, L, x, stand) {
  const { box, tube, torus, tri, solid, shadow, decal, art, hex, h, r, lampAt, wallBeams } = kit, iron = { gloss: .35 }, z = 2.1;
  wallBeams(L, [-L / 2 + .3, L / 2 - .3]);
  if (!stand.beside) return;
  box(s, .11, z, 5, .22, 3.8, '#77736b', { split: 1.2 });
  solid(s, .11, z, 5, .22, 3.8);
  // A sheet of dark stone keeps the heat off the timber.
  for (let j = 0; j < 7; j++) for (let i = 0; i < 4 + j % 2; i++) {
    // Every other row begins and ends with half a stone.
    const from = Math.max(0, i - j % 2 * .5), to = Math.min(4, i + 1 - j % 2 * .5);
    box(s - 2.5 + (from + to) * .625, .56 + j * .72, .16, (to - from) * 1.25 - .03, .7, .2 + r() * .05, ['#6b6863', '#75726b', '#625f5b'][(i * 5 + j * 3) % 3], { back: false });
  }
  solid(s, 1.9, z, 2.9, 2.2, 1.9);
  for (const a of [-1.2, 1.2]) for (const b of [-.7, .7]) tube([s + a, .2, z + b], [s + a * .92, .85, z + b * .9], .1, '#191a1b', { ...iron, r1: .16 });
  box(s, 1.95, z, 2.9, 2.2, 1.9, '#1d1e1f', { ...iron, split: 1 });
  box(s, 3.1, z, 3.2, .16, 2.2, '#232425', { gloss: .5, split: 1.1 });
  box(s, .92, z + .1, 3.1, .14, 2.3, '#232425', iron);
  box(s, 1.98, z + .97, 2.3, 1.7, .1, '#151617', { gloss: .5, back: false });
  decal('fire', s, 2.02, z + 1.03, 1.75, 1.2, -1);
  for (const [cx, cy, w, tall] of [[0, 2.7, 1.95, .12], [0, 1.34, 1.95, .12], [-.94, 2.02, .12, 1.4], [.94, 2.02, .12, 1.4]]) box(s + cx, cy, z + 1.06, w, tall, .1, '#232425', { gloss: .5, back: false });
  tube([s + 1.3, 2, z + 1.02], [s + 1.3, 2, z + 1.3], .06, '#a07a48', { group: 'steel', gloss: .9 });
  tube([s, 3.1, z - .3], [s, h, z - .3], .34, '#1f2021', { gloss: .35, seg: 12, cap: false });
  torus([s, 3.4, z - .3], .37, .05, '#2b2c2d', { gloss: .5, axis: 1, seg: 14 });
  torus([s, 6.6, z - .3], .36, .04, '#2b2c2d', { gloss: .5, axis: 1, seg: 14 });
  solid(s, 7, z - .3, .6, 7.6, .6);
  // A kettle that has been on it all day.
  tube([s - .7, 3.18, z + .2], [s - .7, 3.7, z + .2], .46, '#8a5230', { group: 'steel', r1: .34, gloss: .8, seg: 14 });
  tube([s - .3, 3.35, z + .2], [s + .1, 3.72, z + .2], .08, '#8a5230', { group: 'steel', r1: .05, gloss: .8, seg: 6 });
  torus([s - .7, 3.86, z + .2], .3, .03, '#2b2c2d', { gloss: .4, seg: 12 });
  lampAt([s, 2, z + 1.6], [0, 0, 1], 9, -1, [1.3, .58, .2], .5);
  // Split logs, laid up between two uprights.
  const room = Math.min(3, L / 2 - s - 3.1), from = L / 2 - .55 - room, [u0, v0, u1, v1] = art.rings;
  if (room > 1.2) {
    solid(from + room / 2, 1.9, 1.1, room, 3.6, 1.7);
    for (const a of [from - .1, from + room + .1]) box(a, 2.1, 1.1, .14, 4.2, 1.5, '#2b2620', { split: 1.4 });
    const size = .3, across = Math.floor(room / (size * 2));
    for (let row = 0; row < 7; row++) for (let i = 0; i < across - row % 2; i++) {
      const cx = from + size + i * size * 2 + row % 2 * size + (room - across * size * 2) / 2, cy = .3 + row * .53, near = 1.85 + r() * .22, big = size * (.98 + r() * .14), off = r() * 6;
      tube([cx, cy, .4], [cx, cy, near], big, '#5a402b', { seg: 7, cap: false });
      for (let k = 0; k < 7; k++) {
        const ends = [[0, 0], ...[k, k + 1].map(q => [Math.cos(q / 3.5 * Math.PI + off), Math.sin(q / 3.5 * Math.PI + off)])];
        tri('art', ends.map(([a, b]) => [cx + a * big, cy + b * big, near]), [[0, 0, 1]], ends.map(([a, b]) => [(u0 + u1) / 2 + a * (u1 - u0) * .49, (v0 + v1) / 2 + b * (v1 - v0) * .49]), [1, .94, .84], 0);
      }
    }
  }
  // The guitar leans on the wall between the table and the hearth.
  const near = x + (stand.table ? 7.4 : 5.1), g = (near + s - 2.5) / 2, fits = s - 2.5 - near > 1.8;
  if (fits) kit.leaning({ angle: -.16, y: 0, z: 1 }, () => {
    const half = [[0, .02], [.5, .06], [.8, .35], [.84, .75], [.64, 1.15], [.52, 1.42], [.6, 1.75], [.58, 2.02], [.36, 2.2], [0, 2.24]], corners = [...half, ...half.slice(1, -1).reverse().map(([a, b]) => [-a, b])], z0 = 1, deep = .44;
    // Its corners are cut off once, which rounds it.
    const outline = corners.flatMap((p, i) => { const q = corners[(i + 1) % corners.length]; return [.25, .75].map(share => p.map((v, k) => v + (q[k] - v) * share)); });
    outline.forEach((p, i) => {
      const q = outline[(i + 1) % outline.length], n = [q[1] - p[1], p[0] - q[0], 0], long = Math.hypot(...n);
      tri('plain', [[g, 1.1, z0], [g + p[0], p[1], z0], [g + q[0], q[1], z0]], [[0, 0, 1]], [[0, 0], [0, 0], [0, 0]], hex('#c98a45'), .7);
      const side = [[g + p[0], p[1], z0], [g + q[0], q[1], z0], [g + q[0], q[1], z0 - deep], [g + p[0], p[1], z0 - deep]];
      for (const part of [[0, 1, 2], [0, 2, 3]]) tri('plain', part.map(k => side[k]), [n.map(v => v / long)], [[0, 0], [0, 0], [0, 0]], hex('#5a2e18'), .7);
    });
    tube([g, 1.52, z0], [g, 1.52, z0 + .012], .27, '#140c07', { seg: 16 });
    torus([g, 1.52, z0], .3, .018, '#3a2010', { seg: 16 });
    box(g, .72, z0 + .03, .6, .1, .06, '#2a170d', { gloss: .4 });
    box(g, 2.95, z0 + .03, .23, 2.6, .1, '#2a170d', { gloss: .4 });
    box(g, 4.5, z0 - .02, .33, .66, .09, '#5a2e18', { gloss: .6 });
    for (const a of [-1, 1]) for (let i = 0; i < 3; i++) tube([g + a * .16, 4.3 + i * .2, z0], [g + a * .3, 4.3 + i * .2, z0], .035, '#d9d4c4', { group: 'steel', gloss: .8, seg: 5 });
    for (let i = 0; i < 6; i++) box(g - .075 + i * .03, 2.5, z0 + .09, .008, 3.6, .008, '#d8c9a0', { group: 'steel', gloss: .8, back: false });
  });
  if (fits) { solid(g, 1.1, .7, 1.4, 2.2, .4); shadow(g, .8, 1.6, .9, .8); }
}
