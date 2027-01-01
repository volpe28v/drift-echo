// What a driver leaves lying about the pit mat, at true size and after goods of enjoy smile Co.: a unit of the garage's
// measure is about 23 cm. Places are told as [along the mat from its middle, out from the wall]. The mat reaches .8 and .53
// each way. Nothing stands on it or before it, where the course and whoever sets a car down are. The cars are drawn over the
// room, so what is high would show through the second car, which waits at the low end: only low things lie there.
// Boxes for 16 cells of the size AAA, 6 cm each way. The lid is flat for `top` to either side of its middle, and the
// logo lies there: which it is on the sheet of pictures, and how wide. They are so far in that from the sofa the lids are
// out of sight altogether, and not cut by its arm.
const replayPitBoxes = [
  { at: [-.01, -.81], turn: .07, trays: { loft: '#e8792a', wood: '#a8420f' }, logo: 'stickMrdOrange', wide: .19 },
  { at: [.348, -.81], turn: -.1, trays: { loft: '#6fb53a', wood: '#3f7a22' }, logo: 'stickBall', wide: .165 },
];
// The low sun of the workshop falls right on them, so the white and the trays are painted deeper there.
const replayPitWhites = { loft: '#dcdbd6', wood: '#a29d92' };
const replayPitBox = { half: .132, tall: .264, top: .113 };
const replayPitTire = { radius: .055, wide: .044 };
const replayPitVise = { at: [.746, -.78], turn: .1 };
// The transmitter stands on its foot behind the corner of the mat, where from the sofa it is before none of its logos, and
// turns the wheel at its side to whoever comes from the course. The drivers lie at the low end, so far back that whoever
// walks up sees the logos over them. Where the mat was moved so far to the wall that the sofa is in the way of the
// transmitter, they change places.
const replayPitSender = depth => depth > 5.575 ? { at: [-.63, -.77], turn: -.12 } : { at: [-.995, -.57], turn: Math.PI / 2 };
const replayPitDrivers = depth => depth > 5.575
  ? [{ from: [-.935, -.5], turn: Math.PI / 2 + .02, ring: true }, { from: [-1.07, .09], turn: -Math.PI / 2 + .09 }]
  : [{ from: [-.84, -.7], turn: .06, ring: true }, { from: [-.22, -.84], turn: 3.2 }];
// Where the pictures of the wheels are on the sheet of the garage.
const replayPitPictures = { steer: [910, 1530, 200, 200], tire: [910, 1740, 200, 200] };

// A pen for discs about the middle of a square picture.
function replayPitDiscs(c, w, h) {
  c.translate(w / 2, h / 2);
  return (radius, fill) => { c.fillStyle = fill; c.beginPath(); c.arc(0, 0, radius, 0, 2 * Math.PI); c.fill(); };
}

// The face of a wheel to steer with: a mesh of spokes in one color, with a disc of steel and its caliper behind it.
function paintReplayPitSteer(c, w, h, { rim: color, caliper }) {
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
  const r = w / 2, round = replayPitDiscs(c, w, h);
  round(r * .86, '#0b0c0e');
  round(r * .66, '#a9adb0');
  round(r * .34, '#0b0c0e');
  c.lineCap = 'butt';
  c.strokeStyle = caliper;
  c.lineWidth = r * .26;
  c.beginPath(); c.arc(0, 0, r * .6, -1, -.1); c.stroke();
  c.strokeStyle = color;
  c.lineWidth = r * .075;
  for (let i = 0; i < 10; i++) for (const s of [-1, 1]) {
    const a = i / 5 * Math.PI, b = a + s * .42;
    c.beginPath(); c.moveTo(Math.cos(a) * r * .2, Math.sin(a) * r * .2); c.lineTo(Math.cos(b) * r * .9, Math.sin(b) * r * .9); c.stroke();
  }
  round(r * .25, color);
  round(r * .12, '#c4c6c6');
}

// The side of a tire without a groove, on a white wheel of five double spokes.
function paintReplayPitTire(c, w, h) {
  c.fillStyle = '#1b1c1e';
  c.fillRect(0, 0, w, h);
  const r = w / 2, round = replayPitDiscs(c, w, h);
  round(r * .74, '#eceae4');
  round(r * .62, '#26282a');
  c.strokeStyle = '#eceae4';
  c.lineWidth = r * .12;
  for (let i = 0; i < 5; i++) for (const s of [-.17, .17]) {
    const a = i / 2.5 * Math.PI;
    c.beginPath(); c.moveTo(Math.cos(a) * r * .1, Math.sin(a) * r * .1); c.lineTo(Math.cos(a + s) * r * .68, Math.sin(a + s) * r * .68); c.stroke();
  }
  round(r * .2, '#eceae4');
  round(r * .09, '#77797b');
}

const replayPitColors = { loft: { rim: '#2f74d8', caliper: '#d8412f' }, wood: { rim: '#cf2a22', caliper: '#d9b02c' } };

// Four tires as they came off: two on each other, one beside them, and one that leans on the box for the cells. Each is
// told by the middle of its lower side and the way it faces.
function replayPitTires() {
  const { radius, wide } = replayPitTire, { at: [x, z], turn } = replayPitBoxes[1], lean = .36;
  const out = [-Math.sin(turn), Math.cos(turn)], away = replayPitBox.half + .003 + radius * Math.sin(lean), aside = -.07;
  return [
    { from: [1.047, 0, -.7], way: [0, 1, 0] },
    { from: [1.053, wide, -.704], way: [0, 1, 0], turned: .5 },
    { from: [1.09, 0, -.86], way: [0, 1, 0], turned: .2 },
    { from: [x + Math.cos(turn) * aside + out[0] * away, radius * Math.cos(lean), z + Math.sin(turn) * aside + out[1] * away],
      way: [out[0] * Math.cos(lean), Math.sin(lean), out[1] * Math.cos(lean)], both: true },
  ];
}

// What the things of the pit are made with, out of the triangles of a garage.
function replayPitMaker({ tri, quad, art, hex }) {
  const unit = v => { const long = Math.hypot(...v); return v.map(value => value / long); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // A place of its own on the floor: from there, `on` leads into the room and `way` only turns.
  const standing = ([x, z], turn, up = 0) => {
    const c = Math.cos(turn), s = Math.sin(turn), way = ([a, b, d]) => [a * c - d * s, b, a * s + d * c];
    return { way, on: p => { const [a, b, d] = way(p); return [x + a, up + b, z + d]; } };
  };
  // A square tower through rings of [half its width, height], each stretch in a color of its own.
  const tower = ({ on, way }, rings, gloss = .25) => {
    for (let i = 1; i < rings.length; i++) {
      const [r0, y0] = rings[i - 1], [r1, y1, color] = rings[i];
      if (!color) continue;
      for (let k = 0; k < 4; k++) {
        const c = [1, 0, -1, 0][k], s = [0, 1, 0, -1][k], p = (r, a, y) => on([a * r * c - r * s, y, a * r * s + r * c]), n = unit([-(y1 - y0) * s, r0 - r1, (y1 - y0) * c]);
        quad('plain', p(r0, -1, y0), p(r0, 1, y0), p(r1, 1, y1), p(r1, -1, y1), way(n), [0, 0, 1, 1], hex(color), gloss);
      }
    }
  };
  // A block that stands on something: nobody sees its underside.
  const block = ({ on, way }, [x, y, z], [w, h, d], color, group = 'plain', gloss = .35) => {
    const p = (a, b, c) => on([x + a * w / 2, y + b * h, z + c * d / 2]);
    for (const [corners, n] of [
      [[p(-1, 0, 1), p(1, 0, 1), p(1, 1, 1), p(-1, 1, 1)], [0, 0, 1]], [[p(1, 0, -1), p(-1, 0, -1), p(-1, 1, -1), p(1, 1, -1)], [0, 0, -1]],
      [[p(1, 0, 1), p(1, 0, -1), p(1, 1, -1), p(1, 1, 1)], [1, 0, 0]], [[p(-1, 0, -1), p(-1, 0, 1), p(-1, 1, 1), p(-1, 1, -1)], [-1, 0, 0]],
      [[p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)], [0, 1, 0]]]) quad(group, ...corners, way(n), [0, 0, .5, .5], hex(color), gloss);
  };
  // What is turned on a lathe about `axis`: rings of [how far along, radius, color of the stretch that ends there, how
  // much its edge is rounded over]. `face` closes it at a place of its own, in a color or in a picture.
  const turned = (from, axis, seg, spin = 0) => {
    const w = unit(axis), u = unit(cross(Math.abs(w[1]) > .9 ? [1, 0, 0] : [0, 1, 0], w)), v = cross(w, u);
    const out = i => { const a = i / seg * 2 * Math.PI + spin; return u.map((value, k) => value * Math.cos(a) + v[k] * Math.sin(a)); };
    const at = (i, along, r) => { const n = out(i); return from.map((value, k) => value + w[k] * along + n[k] * r); };
    return {
      rings(list, group = 'plain', gloss = .3) {
        for (let j = 1; j < list.length; j++) {
          const [a0, r0, , round0 = 0] = list[j - 1], [a1, r1, color, round1 = 0] = list[j], slope = (r0 - r1) / Math.hypot(a1 - a0, r0 - r1), flat = Math.sqrt(1 - slope * slope);
          for (let i = 0; i < seg; i++) {
            const n = (k, round) => unit(out(k).map((value, q) => value * flat + w[q] * (slope + round)));
            const [p, q, s, t] = [at(i, a0, r0), at(i + 1, a0, r0), at(i + 1, a1, r1), at(i, a1, r1)], [n0, n1, n2, n3] = [n(i, round0), n(i + 1, round0), n(i + 1, round1), n(i, round1)];
            const [e0, e1] = [i / seg, (i + 1) / seg];
            tri(group, [p, q, s], [n0, n1, n2], [[e0, 0], [e1, 0], [e1, 1]], hex(color), gloss);
            tri(group, [p, s, t], [n0, n2, n3], [[e0, 0], [e1, 1], [e0, 1]], hex(color), gloss);
          }
        }
      },
      face(along, r, look, way = 1, gloss = .3) {
        const picture = art[look], n = w.map(value => value * way), uv = i => {
          if (!picture) return [0, 0];
          const [u0, v0, u1, v1] = picture, a = i / seg * 2 * Math.PI;
          return [(u0 + u1) / 2 + Math.cos(a) * (u1 - u0) * .49, (v0 + v1) / 2 + Math.sin(a) * (v1 - v0) * .49];
        };
        for (let i = 1; i + 1 < seg; i++) tri(picture ? 'art' : 'plain', [0, i, i + 1].map(k => at(k, along, r)), [n], [0, i, i + 1].map(uv), picture ? [1, 1, 1] : hex(look), gloss);
      },
    };
  };
  return { standing, tower, block, turned };
}

// A transmitter like a pistol, about 19 cm tall: a flat foot, a grip that leans forward out of it with the trigger before it,
// and over that the body, which climbs to the front and ends in the bulge of the aerial. At its right side is the wheel, in a
// grip of black foam about a rim and spokes in one color. Told in cm: ahead of the grip, up from the foot, and to the right.
// `on` puts a place of its own where it belongs, and `way` turns a direction.
function addReplayPitSender(kit, { on, way }, color) {
  const { tri, hex } = kit, cm = .044, black = '#1f2023', dull = .22, put = p => on(p.map(value => value * cm));
  const flat = (corners, paint = black, group = 'plain') => {
    const [a, b, c] = corners, e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], long = Math.hypot(...n), facing = way(n.map(v => v / long));
    for (let i = 1; i + 1 < corners.length; i++) tri(group, [corners[0], corners[i], corners[i + 1]].map(put), [facing], [[0, 0], [1, 0], [1, 1]], hex(paint), dull);
  };
  // Walls between two outlines with as many corners. They look out if the corners run round to the left, seen from the second.
  const walls = (from, to) => from.forEach((p, i) => { const k = (i + 1) % from.length; flat([p, from[k], to[k], to[i]]); });
  const slab = (y, back, front, half) => [[back, y, half], [front, y, half], [front, y, -half], [back, y, -half]];
  const foot = [slab(0, -5, 9, 4), slab(1, -5, 9, 4), slab(1.9, -4.2, 7.6, 2.9)];
  walls(foot[0], foot[1]); walls(foot[1], foot[2]); flat(foot[2]); flat([...foot[0]].reverse());
  const grip = (y, a, deep, half) => [[-1, .5], [-.4, 1], [.7, 1], [1, 0], [.7, -1], [-.4, -1], [-1, -.5]].map(([k, side]) => [a + k * deep, y, side * half]);
  walls(grip(1.8, -1.7, 2, 1.5), grip(11, .7, 1.9, 1.3));
  // Outlines seen from the right side, the corners run round from the lower back.
  const side = (outline, s, share = 1) => outline.map(([a, y]) => [1.8 + (a - 1.8) * share, 13.8 + (y - 13.8) * share, s]);
  const body = [[-3.2, 10.5], [1.8, 10.2], [7, 11.9], [8, 14.8], [6.9, 17.2], [1.5, 17], [-4.1, 13.4], [-4.6, 11.9]];
  walls(side(body, -1.4), side(body, 1.4)); walls(side(body, 1.4), side(body, 2.1, .88)); walls(side(body, -2.1, .88), side(body, -1.4));
  flat(side(body, 2.1, .88)); flat(side(body, -2.1, .88).reverse());
  const trigger = [[1.6, 10.6], [2, 8.4], [3.9, 7.9], [3, 10.6]];
  walls(trigger.map(p => [...p, -.5]), trigger.map(p => [...p, .5])); flat(trigger.map(p => [...p, .5])); flat(trigger.map(p => [...p, -.5]).reverse());
  walls(slab(16.6, 4.2, 7.4, 1.1), slab(19.3, 5.1, 6.4, .8)); flat(slab(19.3, 5.1, 6.4, .8));
  // A panel let into the side behind the wheel, and the slots before it.
  flat([[-3.4, 12, 2.13], [-.2, 11.6, 2.13], [.6, 14.6, 2.13], [-3.1, 13.2, 2.13]], '#2c2e32');
  for (const y of [15.1, 14.1]) flat([[6.2, y - .5, 2.13], [6.8, y, 2.13], [6.8, y + .35, 2.13], [6.2, y - .15, 2.13]], '#08090a');
  const axis = way([0, 0, 1]), hub = [4.2, 13.5], { turned } = replayPitMaker(kit), radius = 3.2 * cm, wide = radius * .8;
  turned(put([...hub, 2]), axis, 8).rings([[0, 2.9 * cm], [1.1 * cm, 2.4 * cm, black]], 'plain', dull);
  const wheel = turned(put([...hub, 2.9]), axis, 14);
  wheel.rings([[0, radius], [wide * .86, radius, '#17181a', .35], [wide, radius * .88, '#17181a'], [wide * .8, radius * .8, color]], 'plain', .12);
  wheel.face(wide * .8, radius * .8, 'steer', 1, .5);
}

// The one on the sofa lies on its left side, with the wheel up. `y` is the top of the cushion.
function addReplaySofaSender(kit, [x, y, z], color) {
  // Its foot is wider than its body, so it lies with its head a little lower.
  const tip = Math.atan(1.9 / 17), c = Math.cos(tip), s = Math.sin(tip), turn = .3, cs = Math.cos(turn), sn = Math.sin(turn);
  const way = ([a, up, right]) => { const along = up * c + right * s; return [along * cs - a * sn, right * c - up * s, along * sn + a * cs]; };
  addReplayPitSender(kit, { way, on: p => { const [a, b, d] = way(p); return [x + a, y + 4 * .044 * c + b, z + d]; } }, color);
}

// `x` and `z` are the middle of the mat, and `kind` the garage it lies in.
function furnishReplayPit(kit, [x, z], kind) {
  const { quad, art } = kit, { standing, tower, block, turned } = replayPitMaker(kit), move = ([a, b]) => [x + a, z + b], sender = replayPitSender(z);
  // The rug of the sofa reaches out to here, and what stands farther in stands on it.
  const rug = 5.2, under = at => z + at[1] < rug ? .022 : 0;
  const dark = (at, wide, deep = wide) => kit.shadow(...move(at), wide, deep, .8, rug);
  addReplayPitSender(kit, standing(move(sender.at), sender.turn, under(sender.at)), replayPitColors[kind].rim);
  {
    // Its foot reaches farther ahead of the grip than behind it.
    const ahead = [Math.cos(sender.turn), Math.sin(sender.turn)];
    dark(sender.at.map((value, k) => value + ahead[k] * .09), ...ahead[1] > .7 ? [.62, .8] : [.8, .62]);
  }
  for (const { at, turn, trays, logo, wide } of replayPitBoxes) {
    dark(at, .5);
    const place = standing(move(at), turn, under(at)), { half, tall, top } = replayPitBox, [u0, v0, u1, v1] = art[logo], deep = wide * (v1 - v0) / (u1 - u0);
    tower(place, [[half - .006, 0], [half - .003, .168, replayPitWhites[kind]], [half + .001, .168, trays[kind]], [half + .001, .184, trays[kind]], [half + .006, .184, '#1a1b1d'], [half + .006, tall - .026, '#1a1b1d'], [top, tall, '#1a1b1d']]);
    quad('plain', ...[[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => place.on([a * top, tall, b * top])), [0, 1, 0], [0, 0, 1, 1], kit.hex('#1a1b1d'), .25);
    quad('art', ...[[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => place.on([a * wide / 2, tall + .002, b * deep / 2])), [0, 1, 0], [u0, v1, u1, v0], [1, 1, 1], .1);
    block(place, [0, .15, half + .008], [.07, .06, .016], '#1a1b1d');
  }
  {
    dark(replayPitVise.at, .56, .46);
    const place = standing(move(replayPitVise.at), replayPitVise.turn, under(replayPitVise.at)), black = '#1c1d20', steel = '#c3c5c4', [nx, , nz] = place.way([1, 0, 0]);
    block(place, [-.03, 0, 0], [.3, .05, .25], black);
    block(place, [-.12, .05, 0], [.08, .2, .2], black);
    block(place, [.045, .07, 0], [.07, .18, .2], black);
    block(place, [-.07, .18, 0], [.02, .075, .2], steel, 'steel', .8);
    block(place, [0, .18, 0], [.02, .075, .2], steel, 'steel', .8);
    block(place, [-.035, .09, 0], [.09, .03, .06], steel, 'steel', .8);
    turned(place.on([.08, .13, 0]), [nx, 0, nz], 4).rings([[0, .014], [.05, .014, steel]], 'steel', .8);
    const knob = turned(place.on([.125, .13, 0]), [nx, 0, nz], 7);
    knob.rings([[0, .036], [.012, .05, '#c9281f'], [.048, .05, '#c9281f', .4]], 'plain', .6);
    knob.face(.048, .05, '#c9281f', 1, .6);
  }
  for (const { from: [a, b, c], way, turned: spin = 0, both } of replayPitTires()) {
    if (!b) dark([a, c], .2);
    const { radius, wide } = replayPitTire, tire = turned([x + a, b + under([a, c]), z + c], way, 12, spin);
    tire.rings([[0, radius, null, -.35], [wide, radius, '#1b1c1e', .35]], 'plain', .1);
    tire.face(wide, radius, 'tire', 1, .1);
    if (both) tire.face(0, radius, 'tire', -1, .1);
  }
  for (const { from, turn, ring } of replayPitDrivers(z)) {
    dark([from[0] + Math.cos(turn) * .3, from[1] + Math.sin(turn) * .3], ...Math.abs(Math.sin(turn)) > .7 ? [.14, .8] : [.8, .14]);
    const [a, b] = move(from), green = '#6cc22f', way = [Math.cos(turn), 0, Math.sin(turn)], up = .031 + under([a, Math.min(from[1], from[1] + Math.sin(turn) * .62)]), grip = turned([a, up, b], way, 7);
    grip.rings([[0, .031], ...ring ? [[.27, .031, green], [.32, .031, '#d5d7d6']] : [[.32, .031, green]], [.375, .013, green]], 'steel', .7);
    grip.face(0, .031, green, -1, .7);
    turned([a, up, b], way, 3).rings([[.37, .008], [.62, .008, '#8f9294']], 'steel', .8);
  }
}
