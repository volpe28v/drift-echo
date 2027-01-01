// The inside of a drift car, as a camera bolted to its cage films it: the stripped shell, the cage, the dash, the
// driver at the wheel. Places are told in car lengths: along the car, up, and to its right, where the driver sits.

// The wheel: its middle, the way up its face, the way out of it toward the driver, and the radius of its rim.
const replayCabinWheel = (() => {
  const size = Math.hypot(.25, 1);
  return { at: [.044, .182, .086], up: [.25 / size, 1 / size, 0], out: [-1 / size, .25 / size, 0], side: [0, 0, 1], radius: .042, thick: .0036 };
})();

// The kinds of stuff in the cabin, as the shader tells them apart.
const replayCabinStuff = { shell: 0, cage: 1, flock: 2, suede: 3, metal: 4, carbon: 5, suit: 6, rubber: 7, screen: 8, helmet: 9, belt: 10, glove: 11, mark: 12, visor: 13, glass: 14, bar: 15, gauge: 16, mirror: 17, wing: 18, jacket: 19, vinyl: 20, cluster: 21, fitting: 22, anodized: 23 };

// The kinds of stuff as names for a shader, so that no number of a kind is written in one.
function replayStuffNames(kinds) {
  return `const float ${Object.entries(kinds).map(([name, kind]) => `STUFF_${name.toUpperCase()} = ${kind}.`).join(', ')};`;
}

// The levers on the tunnel, from their feet to their tops: the handbrake is the one next to the wheel, and the shift lever is beyond it. They stand clear of the arm that goes by above them.
const replayCabinLevers = {
  brake: [[.062, .094, .006], [.0567, .15, .0025], [.0514, .204, -.001]],
  shift: [[.036, .088, -.025], [.032, .142, -.026]],
};

// How far the wheel is turned at a moment, in turns of the driver's hands: the quick rack of a drift car turns the rim
// this many times as far as the front wheels. Evened out over a moment, since a wheel has weight.
const replayRimRatio = 6;
function replayWheelAt(steerAt, time) {
  let sum = 0;
  for (let i = -3; i <= 3; i++) sum += steerAt(time + i * .04) * (4 - Math.abs(i));
  return sum / 16 * replayRimRatio;
}

// When the driver pulls the handbrake, as spans of time: on the way into a slide from a car that goes straight, and where the
// tail is thrown all the way from a deep slide to one on the other side. A smaller change of sides is done at the wheel with
// both hands, and a slide that dies down gets a kick of the clutch: a drifter on film has the left hand at the levers for a
// sixth of the time. A short pull lets the tail go, and it is let off as soon as the car has turned. `far` is how many degrees
// such a throw goes from one side to the other, and `apart` how long the hands then have had the wheel.
const replayHandbrake = { straight: 12, far: 110, apart: 2.5 };
function replayBrakePulls(course) {
  const { points } = course, step = .02, from = points[0].t, count = Math.floor((points[points.length - 1].t - from) / step);
  const slides = Array.from({ length: Math.max(0, count) }, (_, i) => {
    const time = from + i * step, before = replayPoseAt(course, time - .05), after = replayPoseAt(course, time + .05);
    const x = after.x - before.x, z = after.z - before.z, speed = Math.hypot(x, z) * 10 / (course.carScale || 1);
    if (before.gap || after.gap || before.stopped || after.stopped || speed < 1) return { speed: 0, slip: 0 };
    const way = Math.atan2(z, x);
    return { speed, slip: (mixReplayAngle(way, replayPoseAt(course, time).heading, 1) - way) * 180 / Math.PI };
  });
  const pulls = [], span = seconds => Math.round(seconds / step), most = values => values.reduce((a, b) => Math.max(a, b), 0);
  // The tail is told for each side by itself: out to the other side is not out at all.
  const out = (i, side) => Math.max(0, slides[i].slip * side);
  for (let i = span(.5); i < slides.length - span(.5); i++) {
    const { slip, speed } = slides[i], side = Math.sign(slip), last = pulls[pulls.length - 1], start = from + i * step - .15;
    if (speed < 1.6 || Math.abs(slip) < 10 || (last && start - last.to < 1.3)) continue;
    let least = 180;
    for (let k = i - span(.5); k <= i; k++) least = slides[k].speed ? Math.min(least, out(k, side)) : 180;
    if (least > replayHandbrake.straight || out(i, side) - least < 8) continue;
    const next = Array.from({ length: Math.min(span(.8), slides.length - i) }, (_, k) => out(i + k, side)), peak = most(next);
    // The swing has to be ahead still, not all but over.
    if (peak < 28 || peak - least < 20 || peak - out(i, side) < 10) continue;
    // How deep the car was in a slide to the other side a moment ago.
    const over = most(Array.from({ length: Math.min(i, span(1)) + 1 }, (_, k) => out(i - k, -side)));
    if (over > replayHandbrake.straight && (over + peak < replayHandbrake.far || (last && start - last.to < replayHandbrake.apart))) continue;
    const turned = from + (i + next.findIndex(value => value >= least + (peak - least) * .7)) * step;
    pulls.push({ from: start, to: Math.min(start + .7, Math.max(start + .34, turned)) });
  }
  return pulls;
}

// When the driver changes gear, as spans of time, each with the gear it leads to: up into third where the car gathers speed,
// and back into second where it has become slow. Nobody lets go of the wheel for that in a deep slide, and a model car has no
// gears to go by: this is what a driver would do with the speed there is. The hand goes on to the handbrake from the lever
// where a pull follows at once.
const replayGears = { up: 3.3, down: 2.7, hold: .22, slip: 40, apart: 3, clear: .22 };
function replayGearShifts(course, pulls) {
  const { points } = course, first = points[0].t, last = points[points.length - 1].t, step = .02, shifts = [];
  const { up, down, hold, slip: deepest, apart, clear } = replayGears;
  const drive = time => {
    const before = replayPoseAt(course, time - .1), after = replayPoseAt(course, time + .1), x = after.x - before.x, z = after.z - before.z;
    if (before.gap || after.gap || before.stopped || after.stopped) return null;
    const way = Math.atan2(z, x);
    return { speed: Math.hypot(x, z) * 5 / (course.carScale || 1), slip: Math.abs(mixReplayAngle(way, replayPoseAt(course, time).heading, 1) - way) * 180 / Math.PI };
  };
  let gear = null;
  for (let time = first + .4; time < last - .7; time += step) {
    const now = drive(time);
    if (!now) continue;
    // A drive that begins at speed is in third already.
    gear ??= now.speed > up ? 3 : 2;
    const next = gear === 2 ? 3 : 2, end = time + hold;
    if (now.slip > deepest || (gear === 2 ? now.speed < up : now.speed > down)) continue;
    if (shifts.length && time - shifts[shifts.length - 1].to < apart) continue;
    if (pulls.some(span => time < span.to + .45 && end > span.from - clear)) continue;
    const before = drive(time - .2), after = drive(time + .3);
    if (!before || !after || after.slip > deepest + 15) continue;
    // Up only while it still gathers speed, and down only once it has done with braking.
    if (gear === 2 ? after.speed - before.speed < .3 : after.speed < now.speed - .3) continue;
    shifts.push({ from: time, to: end, gear: next });
    gear = next;
  }
  return shifts;
}

// The whole drive as the driver's hands do it, worked out once from its start, since where a hand is depends on where it
// was. Angles are from the top of the wheel, to the right. The hands sit at a quarter to three, a little low, and
// go with the wheel for as long as it turns little. For more, one hand carries the rim over the top, as far as across the
// other arm, while the other stays low on its own side and lets the rim slide through. At the end of its reach the hand
// that carries lets go and comes back for the next grip. A wheel that runs back by itself faster than hands can go is thrown, let through
// open hands, and caught. For a pull of the handbrake or a change of gear the left hand goes to the lever and the right one steers alone. The same drive always gives the same hands, so that a video made twice is the same video.
function planReplayHands(steerAt, from, to, pulls = [], shifts = []) {
  const step = 1 / 60, count = Math.max(2, Math.ceil((to - from) / step) + 1), degree = Math.PI / 180;
  const known = new Map(), steer = i => { if (!known.has(i)) known.set(i, steerAt(from + i * .04)); return known.get(i); };
  // The steering is read at even moments, and between them it is taken to go straight.
  const turnAt = time => replayWheelAt(moment => {
    const at = (moment - from) / .04, i = Math.floor(at);
    return steer(i) + (steer(i + 1) - steer(i)) * (at - i);
  }, time) / degree;
  const turns = Array.from({ length: count }, (_, i) => turnAt(from + i * step));
  const fastest = 400, apart = 48, rest = 94, lowest = 135, clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const hands = [-1, 1].map(side => ({ side, angle: side * rest, off: 0, move: null }));
  const track = hands.map(() => ({ angle: new Float32Array(count), off: new Float32Array(count) }));
  // How far the left hand is on its way to a lever, how far that is the shift lever and not the handbrake, how far the
  // handbrake is pulled, and where the shift lever stands: at -1 in second, and at 1 in third.
  const lever = new Float32Array(count), shift = new Float32Array(count), pull = new Float32Array(count), gear = new Float32Array(count), reach = .3;
  const visits = [...pulls, ...shifts].sort((a, b) => a.from - b.from), started = shifts.length && shifts[0].gear === 2 ? 1 : -1;
  const ease = value => { const share = clamp(value, 0, 1); return share * share * (3 - 2 * share); };
  for (let i = 0; i < count; i++) {
    const speed = i ? (turns[i] - turns[i - 1]) / step : 0, size = Math.abs(speed), way = Math.sign(speed);
    // How much of the wheel's way a hand on it goes along. The rest slides through.
    const grip = size > fastest ? fastest / size : 1, ahead = turns[Math.min(count - 1, i + 24)] - turns[i];
    const calm = size < 90 && Math.abs(ahead) < 70;
    // With the wheel held over to one side, the hands sit turned that way as well.
    const lean = 10 * clamp(turns[i] / 220, -1, 1);
    const now = from + i * step, which = visits.findIndex(span => now < span.to), next = visits[which], past = visits[which < 0 ? visits.length - 1 : which - 1];
    // From one lever the hand goes straight to the other when there is no time for the wheel in between.
    const straight = next && past && next.from - past.to < reach * 2 + .2;
    const visit = next && (straight || now > next.from - reach) ? next : past && now < past.to + reach ? past : null;
    if (visit) {
      lever[i] = visit === past ? ease((past.to + reach - now) / reach) : straight ? 1 : ease((now - visit.from + reach) / reach);
      const is = span => span.gear ? 1 : 0;
      shift[i] = visit === next && straight ? is(past) + (is(next) - is(past)) * ease((now - past.to) / (next.from - past.to)) : is(visit);
      if (!visit.gear) pull[i] = Math.min(ease((now - visit.from) / .1), ease((visit.to - now) / .1));
    }
    const done = shifts.filter(span => span.to <= now).pop(), going = shifts.find(span => now > span.from && now < span.to), stood = done ? done.gear === 3 ? 1 : -1 : started;
    // The lever comes out of one gear, passes the middle, and goes into the other.
    const moved = going ? (now - going.from) / (going.to - going.from) : 0;
    gear[i] = stood * (1 - ease(moved * 2.2) - ease(moved * 2.2 - 1.2));
    for (const hand of hands) {
      const { side } = hand, other = hands[side < 0 ? 1 : 0], alone = visit && side > 0;
      if (visit && side < 0) {
        // While it is at the lever, the place on the rim it will come back to is chosen.
        if (now > (visit.from + visit.to) / 2) hand.angle = Math.min(-rest + lean, other.angle - apart - 12);
        hand.off = 0;
        hand.move = null;
        continue;
      }
      if (hand.move) {
        const { start, goal, span } = hand.move, share = Math.min(1, (hand.move.done += step) / span);
        hand.angle = start + (goal - start) * share * share * share * (10 - 15 * share + 6 * share * share);
        // A hand that steers alone stays on the rim and slides along it.
        hand.off = Math.sin(share * Math.PI) * (alone ? .3 : 1);
        if (share >= 1) hand.move = null;
        continue;
      }
      // As far as over the top to the other side, which the left arm does further than the right one, and as far down as the lap.
      const furthest = side < 0 ? 58 : 44;
      const next = hand.angle + speed * grip * step, down = alone ? 158 : Math.max(lowest, side * hand.angle);
      hand.angle = side * clamp(side * next, -furthest, down);
      const carries = side === -way, reached = carries ? side * hand.angle < 5 - furthest : alone && side * hand.angle > 150;
      hand.off = Math.max(1 - grip, hand.angle === next ? 0 : carries ? .55 : .25);
      // A hand that has the wheel to itself holds it higher, at two o'clock.
      const goal = calm ? side * (alone ? 60 : rest) + lean : side * (carries ? rest : 10);
      if ((alone || !other.move) && Math.abs(goal - hand.angle) > (calm && !alone ? 44 : 20) && (reached || calm)) {
        hand.move = { start: hand.angle, goal, span: Math.max(.24, Math.abs(goal - hand.angle) / 260), done: 0 };
      }
    }
    // Hands do not go through each other: the one in the air, or the one that is looser, gives way.
    const [left, right] = hands, near = apart - (right.angle - left.angle);
    if (near > 0 && !visit) {
      const gives = left.move || (!right.move && left.off >= right.off) ? left : right;
      gives.angle += gives.side * near;
    }
    hands.forEach((hand, k) => { track[k].angle[i] = hand.angle; track[k].off[i] = hand.off; });
  }
  return { from, step, count, turns, track, lever, shift, pull, gear };
}

// What the driver does at a moment: how far the wheel is turned, and where the hands are and how far they are off it.
// A hand has weight, so that it comes and goes over a tenth of a second or so and never jerks.
function replayDriverAt({ from, step, count, turns, track, lever, shift, pull, gear }, time) {
  const at = Math.min(count - 1, Math.max(0, (time - from) / step)), reach = 8, degree = Math.PI / 180;
  const read = (values, place) => {
    const i = Math.min(count - 1, Math.max(0, place)), low = Math.floor(i), high = Math.min(count - 1, low + 1);
    return values[low] + (values[high] - values[low]) * (i - low);
  };
  const even = values => {
    let sum = 0, all = 0;
    for (let i = -reach; i <= reach; i++) { const share = Math.cos(i / (reach + 1) * Math.PI / 2) ** 2; sum += read(values, at + i) * share; all += share; }
    return sum / all;
  };
  const [left, right] = track.map(({ angle, off }) => ({ angle: even(angle) * degree, off: even(off) }));
  return { turn: read(turns, at) * degree, hands: { left: { ...left, lever: read(lever, at), shift: read(shift, at), pull: read(pull, at), gear: read(gear, at) }, right } };
}

// How the driver holds the head over the whole drive, thirty times a second, as a drifter on film does it: the eyes are on
// the way that the car takes over the next second and a half, so that the head is in the next corner about a second before the
// car is, and stays a little to the inside of the nose all through a long one. The head and shoulders lean into the corner
// a moment before the nose goes there, further toward the window than toward the middle of the car, and a little forward. `turn` is to the right, `sway` over the right shoulder, and
// `nod` forward. A head is heavy and comes along evenly.
const replayGaze = { near: .5, far: 1.6, share: .6, most: 70, left: 8, right: 14, early: 8, reach: 7 };
function planReplayHead(course) {
  const { points } = course, from = points[0].t, last = points[points.length - 1].t, step = 1 / 30, count = Math.max(2, Math.ceil((last - from) / step) + 1), degree = Math.PI / 180;
  const { near, far, share: held, most, left, right, early, reach } = replayGaze, size = course.carScale || 1, poses = Array.from({ length: count }, (_, i) => replayPoseAt(course, Math.min(last, from + i * step)));
  // Which way the car goes and which way its nose points, counted on through whole turns, so that a car that comes all the way
  // around does not make the head snap over to the other side.
  const ways = [], noses = [], clear = poses.map(({ gap, stopped }) => !gap && !stopped);
  for (let i = 0; i < count; i++) {
    const a = poses[Math.max(0, i - 2)], b = poses[Math.min(count - 1, i + 2)], moves = clear[i] && Math.hypot(b.x - a.x, b.z - a.z) / size / (4 * step) > .6;
    noses.push(i ? mixReplayAngle(noses[i - 1], poses[i].heading, 1) : poses[0].heading);
    ways.push(moves ? mixReplayAngle(i ? ways[i - 1] : noses[0], Math.atan2(b.z - a.z, b.x - a.x), 1) : i ? ways[i - 1] : noses[0]);
    clear[i] &&= moves;
  }
  const raw = poses.map((_, i) => {
    if (!clear[i]) return [0, 0, 0];
    let sum = 0, all = 0;
    for (let k = Math.round(near / step); k <= Math.round(far / step) && i + k < count && (clear[i + k] || !all); k++) { sum += ways[i + k]; all++; }
    // The two are counted on their own, and may be whole turns apart.
    const now = mixReplayAngle(0, ways[i] - noses[i], 1), look = (now + (all ? sum / all - ways[i] : 0)) / degree;
    const before = Math.min(count - 2, Math.max(0, i + early - 4)), after = Math.min(count - 1, i + early + 4), spin = (noses[after] - noses[before]) / ((after - before) * step) / degree;
    const turn = most * Math.tanh(look * held / most), into = Math.tanh(spin / 90);
    return [turn, (into < 0 ? left : right) * into, 3 * Math.abs(into) + 2 * Math.min(1, Math.abs(turn) / 40)].map(value => value * degree);
  });
  const shares = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.cos((i - reach) / (reach + 1) * Math.PI / 2) ** 2), all = shares.reduce((a, b) => a + b);
  const even = raw.map((_, i) => [0, 1, 2].map(k => shares.reduce((sum, share, j) => sum + share * raw[Math.min(count - 1, Math.max(0, i + j - reach))][k], 0) / all));
  return time => {
    const at = Math.min(count - 1, Math.max(0, (time - from) / step)), low = Math.floor(at), high = Math.min(count - 1, low + 1);
    const [turn, sway, nod] = even[low].map((value, k) => value + (even[high][k] - value) * (at - low));
    return { turn, sway, nod };
  };
}

// What the driver's feet do, worked out from the drive as well. Nothing tells the pedals of a model car: this is what a
// driver would do to have it go so. The times are those of a drifter filmed at the pedals. `press` is how long a foot takes
// down or up, `release` how long the clutch takes to come up after it was held, and `cross` how long the right foot takes from one
// pedal to the other. Between two uses of the clutch less than `hold` apart it stays down, and with less than `wait` between them
// the foot stays over it.
const replayPedals = { press: .13, release: .22, cross: .14, kick: .31, hold: .35, wait: 3, apart: 1.6, slow: -1.7, slide: 24 };
// Spans of time in their order, with those less than `apart` from each other made one.
function joinReplaySpans(spans, apart) {
  const joined = [];
  for (const { from, to } of [...spans].sort((a, b) => a.from - b.from)) {
    const last = joined[joined.length - 1];
    if (last && from - last.to < apart) last.to = Math.max(last.to, to);
    else joined.push({ from, to });
  }
  return joined;
}
// The spans of time in which the clutch is down, and those in which the right foot is on the brake.
//  - A pull of the handbrake: the clutch goes down with it and comes up last. Where the car is to lose speed too, the right
//    foot goes over for a tap of the brake.
//  - A change of gear: the clutch goes down before the hand moves the lever, and comes up after.
//  - A slide that dies down in the middle of a corner and then grows again: that is a kick, short and with the throttle open.
//  - A car that loses speed while it is not sliding: the brake.
function planReplayPedals(course, pulls, shifts) {
  const { points } = course, step = .02, from = points[0].t, count = Math.max(2, Math.ceil((points[points.length - 1].t - from) / step) + 1), size = course.carScale || 1;
  const { press, release, kick, hold, wait, apart, slow, slide } = replayPedals, degree = Math.PI / 180, within = i => Math.min(count - 1, Math.max(0, i));
  const raw = Array.from({ length: count }, (_, i) => {
    const time = from + i * step, now = replayPoseAt(course, time), a = replayPoseAt(course, time - .08), b = replayPoseAt(course, time + .08);
    if (now.gap || now.stopped || a.gap || b.gap) return { speed: 0, slip: 0 };
    const x = b.x - a.x, z = b.z - a.z, speed = Math.hypot(x, z) / .16 / size, way = Math.atan2(z, x);
    return { speed, slip: speed > .8 ? Math.abs(mixReplayAngle(way, now.heading, 1) - way) / degree : 0 };
  });
  const even = (name, reach) => raw.map((_, i) => { let sum = 0; for (let k = -reach; k <= reach; k++) sum += raw[within(i + k)][name] * (reach + 1 - Math.abs(k)); return sum / (reach + 1) ** 2; });
  const speeds = even('speed', 9), slips = even('slip', 5), gains = speeds.map((_, i) => (speeds[within(i + 6)] - speeds[within(i - 6)]) / (12 * step));
  const spin = slips.map((_, i) => (slips[within(i + 4)] - slips[within(i - 4)]) / (8 * step)), at = time => within(Math.round((time - from) / step));
  const clutch = joinReplaySpans([...pulls.map(span => ({ from: span.from - .06, to: span.to + .28 })), ...shifts.map(span => ({ from: span.from - .16, to: span.to + .22 }))], hold).map(span => ({ ...span, up: release }));
  const brake = pulls.filter(span => speeds[at(span.from - .1)] - speeds[at(span.to + .2)] > .5).map(span => ({ from: span.from - .02, to: Math.min(span.to, span.from + .4) }));
  for (let i = 0; i < count; i++) {
    if (gains[i] > slow || slips[i] > 14 || speeds[i] < 1) continue;
    let end = i;
    while (end < count - 1 && gains[end] < slow * .4 && slips[end] < slide) end++;
    if ((end - i) * step >= .3) brake.push({ from: from + i * step, to: from + end * step });
    i = Math.max(i, end);
  }
  for (let i = 30; i < count - 30; i++) {
    const time = from + i * step, low = slips[i];
    if (low < 16 || low > 48 || speeds[i] < 1.4) continue;
    const before = Math.max(...slips.slice(i - 25, i)), after = Math.max(...slips.slice(i, i + 25));
    if (low > Math.min(...slips.slice(i - 12, i + 13)) || before - low < 3 || after - low < 4) continue;
    if (clutch.some(span => time < span.to + (span.kick ? apart : .4) && time + kick > span.from - .4) || brake.some(span => time < span.to + .3 && time + kick > span.from - .3)) continue;
    clutch.push({ from: time - kick * .6, to: time + kick * .4, kick: true });
  }
  // Every value goes to and from the pedal in an even swing, so a span is as long as the foot is away from its rest.
  const ease = value => { const share = Math.min(1, Math.max(0, value)); return share * share * (3 - 2 * share); };
  const pressed = (spans, time, takes) => spans.reduce((most, span) => Math.max(most, Math.min(ease((time - span.from) / takes), ease((span.to - time) / (span.up ?? takes)))), 0);
  const near = (spans, time, margin, takes) => pressed(spans.map(span => ({ from: span.from - margin - takes, to: span.to + margin + takes })), time, takes);
  const wanted = raw.map((_, i) => {
    if (speeds[i] < .4) return 0;
    // On the way the throttle follows how the car gathers speed. In a slide it is held well open, more where the slide dies down,
    // and less where it grows too fast.
    const out = ease((slips[i] - 8) / 16), straight = Math.min(1, Math.max(.12, .45 + gains[i] * .08)), held = Math.min(1, Math.max(.3, .74 - spin[i] / 400));
    return straight + (held - straight) * out;
  });
  // The foot does not follow every tremble of the car: it stays where it is until that is well off.
  let stays = wanted[0];
  const steady = wanted.map(value => stays = Math.min(value + .1, Math.max(value - .1, stays)));
  const gas = steady.map((_, i) => { let sum = 0; for (let k = -8; k <= 8; k++) sum += steady[within(i + k)] * (9 - Math.abs(k)); return sum / 81; });
  const { cross } = replayPedals, plan = { from, step, count, spans: { clutch, brake }, clutch: [], brake: [], gas: [], over: [], ready: [] };
  const waits = joinReplaySpans(clutch, wait), lifts = shifts.map(span => ({ from: span.from - .18, to: span.to + .16 }));
  for (let i = 0; i < count; i++) {
    const time = from + i * step, over = near(brake, time, 0, cross);
    plan.clutch.push(pressed(clutch, time, press));
    plan.over.push(over);
    plan.brake.push(pressed(brake, time, press) * ease((over - .7) / .3));
    plan.gas.push(gas[i] * (1 - ease(over * 1.8)) * (1 - .8 * pressed(lifts, time, .12)));
    // The left foot waits over the clutch where it is soon used again, and otherwise stands on its rest.
    plan.ready.push(near(waits, time, .12, .22));
  }
  return plan;
}
function replayFeetAt({ from, step, count, ...plan }, time) {
  const at = Math.min(count - 1, Math.max(0, (time - from) / step)), low = Math.floor(at), high = Math.min(count - 1, low + 1);
  return Object.fromEntries(['clutch', 'brake', 'gas', 'over', 'ready'].map(name => [name, plan[name][low] + (plan[name][high] - plan[name][low]) * (at - low)]));
}

const replayDriverPlans = new WeakMap();
// The driver of a course. The plan is kept for as long as its points are, which a copy of the course in another paint shares.
function replayCourseDriverPlan(course) {
  let plan = replayDriverPlans.get(course.points);
  if (!plan) {
    const { points } = course, pulls = replayBrakePulls(course);
    const shifts = replayGearShifts(course, pulls);
    plan = planReplayHands(moment => replaySteerAt(course, moment), points[0].t, points[points.length - 1].t, pulls, shifts);
    plan.feet = planReplayPedals(course, pulls, shifts);
    plan.headAt = planReplayHead(course);
    replayDriverPlans.set(course.points, plan);
  }
  return plan;
}
function replayCourseDriverAt(course, time) {
  const plan = replayCourseDriverPlan(course);
  return { ...replayDriverAt(plan, time), head: plan.headAt(time), feet: replayFeetAt(plan.feet, time) };
}
// The driver's head alone, of the same plan: for the eyes in it, which are asked for more often than the cabin is drawn.
const replayCourseHeadAt = (course, time) => replayCourseDriverPlan(course).headAt(time);

const replayVector = {
  add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit: a => { const size = Math.hypot(...a) || 1; return [a[0] / size, a[1] / size, a[2] / size]; },
};

// Gathers corners and the order they are drawn in. Each corner has a place, the way it faces, its place on the stuff,
// the stuff, and how much of the light from the windows gets to it.
function createReplayCabinMesh() {
  const { add, cross, dot, unit } = replayVector, values = [], order = [], stride = 10;
  const put = (at, normal, u, v, stuff) => values.push(...at, ...normal, u, v, stuff, 1) / stride - 1;
  const weave = (first, wide, tall) => {
    for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) {
      const a = first + j * (wide + 1) + i, b = a + wide + 1;
      order.push(a, a + 1, b, b, a + 1, b + 1);
    }
  };
  const mesh = {
    values, order, stride,
    // A surface told by a function of two shares from 0 to 1. It faces `toward` a place.
    sheet(place, wide, tall, stuff, toward = [-.2, .35, -.06], [across, along] = [1, 1]) {
      const first = values.length / stride, e = .004;
      for (let j = 0; j <= tall; j++) for (let i = 0; i <= wide; i++) {
        const u = i / wide, v = j / tall, at = place(u, v);
        const du = add(place(Math.min(1, u + e), v), place(Math.max(0, u - e), v), -1), dv = add(place(u, Math.min(1, v + e)), place(u, Math.max(0, v - e)), -1);
        let normal = unit(cross(du, dv));
        if (dot(normal, add(toward, at, -1)) < 0) normal = normal.map(value => -value);
        put(at, normal, u * across, v * along, stuff);
      }
      weave(first, wide, tall);
    },
    flat(corners, stuff, toward, size) {
      const [a, b, c, d] = corners;
      mesh.sheet((u, v) => add(add(a.map((value, i) => value * (1 - u) + b[i] * u).map(value => value * (1 - v)), d, (1 - u) * v), c, u * v), 1, 1, stuff, toward, size);
    },
    // `back` tells that its far side along the car is seen too.
    box([x0, y0, z0], [x1, y1, z1], stuff, back = true) {
      const far = 9, mid = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
      for (const [axis, low, high] of [[0, x0, x1], [1, y0, y1], [2, z0, z1]]) for (const value of [low, high]) {
        if (!back && axis === 0 && value === high) continue;
        const p = (u, v) => axis === 0 ? [value, y0 + (y1 - y0) * u, z0 + (z1 - z0) * v] : axis === 1 ? [x0 + (x1 - x0) * u, value, z0 + (z1 - z0) * v] : [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, value];
        const toward = [...mid];
        toward[axis] = value === low ? -far : far;
        mesh.sheet(p, 1, 1, stuff, toward);
      }
    },
    // A round thing along a line of places. `radius` is one number, or tells the two half widths at a share of the way:
    // the first lies toward `flat`, the second across it. `from` is added to the share around it.
    tube(places, radius, stuff, { sides = 10, steps = places.length > 2 ? (places.length - 1) * 4 : 1, flat = [0, 1, 0], capped = false, from = 0 } = {}) {
      const last = places.length - 1, first = values.length / stride;
      const along = share => {
        const s = Math.min(last - 1e-6, share * last), i = Math.floor(s), t = s - i;
        const [p0, p1, p2, p3] = [-1, 0, 1, 2].map(k => places[Math.max(0, Math.min(last, i + k))]);
        if (last === 1) return p1.map((value, k) => value + (p2[k] - value) * t);
        return p1.map((_, k) => .5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3));
      };
      let length = 0, before;
      for (let j = 0; j <= steps; j++) {
        const share = j / steps, at = along(share), way = unit(add(along(Math.min(1, share + .01)), along(Math.max(0, share - .01)), -1));
        const rise = Math.abs(dot(way, flat)) > .96 ? [way[1], -way[0], .3] : flat;
        const b = unit(cross(way, rise)), a = cross(b, way), [ra, rb] = typeof radius === 'function' ? radius(share) : [radius, radius];
        if (before) length += Math.hypot(...add(at, before, -1));
        before = at;
        for (let i = 0; i <= sides; i++) {
          const turn = i / sides * 2 * Math.PI, c = Math.cos(turn), s = Math.sin(turn);
          put(add(add(at, a, c * ra), b, s * rb), unit(add(a.map(value => value * c * rb), b, s * ra)), from + i / sides, length, stuff);
        }
      }
      weave(first, sides, steps);
      if (capped) for (const [share, row, sign] of [[0, 0, -1], [1, steps, 1]]) {
        const way = unit(add(along(Math.min(1, share + .01)), along(Math.max(0, share - .01)), -1)).map(value => value * sign);
        const middle = put(along(share), way, 0, 0, stuff);
        for (let i = 0; i < sides; i++) {
          const from = (first + row * (sides + 1) + i) * stride, next = from + stride;
          const p = put(values.slice(from, from + 3), way, .1, 0, stuff), q = put(values.slice(next, next + 3), way, .1, 0, stuff);
          order.push(middle, p, q);
        }
      }
    },
    ball(middle, [rx, ry, rz], stuff, wide = 20, tall = 14) {
      const first = values.length / stride;
      for (let j = 0; j <= tall; j++) for (let i = 0; i <= wide; i++) {
        const a = i / wide * 2 * Math.PI, b = j / tall * Math.PI, n = [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)];
        put([middle[0] + n[0] * rx, middle[1] + n[1] * ry, middle[2] + n[2] * rz], unit([n[0] / rx, n[1] / ry, n[2] / rz]), i / wide, j / tall, stuff);
      }
      weave(first, wide, tall);
    },
  };
  return mesh;
}

// The openings: how high the roof is, and from where to where the windscreen, the side windows and the one behind reach.
// The windscreen lies in a plane, told by the way it faces and how far out it is. A side window ends along the slant of it.
const replayCabinOpenings = { roof: .3111, screen: [.2147, .303], side: [.2168, .3057], slant: 1.753, rear: [.2407, .2949], plane: [.5104, .8599, .2943] };
// The openings of the cabin: how much of what comes along `way` gets in to a place, from 0 to 1. The shader has the
// same rule. `soft` is how far the edges of the light are blurred.
function replayCabinOpen([x, y, z], [a, b, c], soft = .012) {
  const edge = value => { const t = Math.max(0, Math.min(1, value / soft * .5 + .5)); return t * t * (3 - 2 * t); };
  const { roof: high, screen, side: beside, slant, rear, plane: [ahead, above, out] } = replayCabinOpenings;
  const roof = b > 1e-4 ? (high - y) / b : 1e3, side = Math.abs(c) > 1e-4 ? (Math.sign(c) * .205 - z) / c : 1e3;
  const lean = a * ahead + b * above, front = lean > 1e-4 ? (out - x * ahead - y * above) / lean : 1e3, back = a < -1e-4 ? (-.36 - x) / a : 1e3;
  const way = Math.min(roof, side, front, back);
  if (way < 0) return 1;
  const px = x + a * way, py = y + b * way, pz = z + c * way;
  if (way === roof) return 0;
  if (way === front) return edge(py - screen[0]) * edge(screen[1] - py) * edge(.186 - Math.abs(pz));
  if (way === side) return edge(py - beside[0]) * edge(beside[1] - py) * edge(px + .25) * edge(.225 - (py - beside[0]) * slant - px);
  return .5 * edge(py - rear[0]) * edge(rear[1] - py) * edge(.15 - Math.abs(pz));
}

// What stands in the way of the light inside: the dash, the seat, the driver, the tunnel and the doors, as blocks.
const replayCabinBlocks = [
  [.112, .124, -.2, .235, .2, .2], [.1, .204, .036, .16, .216, .136], [.09, .088, -.07, .12, .166, -.004], [-.128, .06, .045, -.103, .245, .127], [-.103, .09, .05, -.038, .214, .122],
  [-.113, .226, .056, -.048, .29, .116], [-.098, .06, .05, .042, .1, .122], [-.2, 0, -.04, .1, .095, .012], [-.34, 0, -.215, .2, .2, -.197], [-.34, 0, .197, .2, .2, .215],
];
function replayCabinShade(at, normal) {
  const count = 44;
  let seen = 0, all = 0;
  for (let i = 0; i < count; i++) {
    const y = 1 - (i + .5) / count * 2, r = Math.sqrt(1 - y * y), turn = i * 2.39996, way = [Math.cos(turn) * r, y, Math.sin(turn) * r];
    const share = replayVector.dot(way, normal);
    if (share <= 0) continue;
    all += share;
    const blocked = replayCabinBlocks.some(([x0, y0, z0, x1, y1, z1]) => {
      let near = .004, far = 9;
      for (const [k, low, high] of [[0, x0, x1], [1, y0, y1], [2, z0, z1]]) {
        const w = Math.abs(way[k]) < 1e-5 ? 1e-5 : way[k], p = (low - at[k]) / w, q = (high - at[k]) / w;
        near = Math.max(near, Math.min(p, q));
        far = Math.min(far, Math.max(p, q));
      }
      // Whoever is on or in a block is not shaded by it from within.
      return near < far && near > .0041;
    });
    // What does not see a window still gets what the cabin itself throws back.
    seen += share * (blocked ? .03 : .08 + .92 * replayCabinOpen(at, way, .02));
  }
  return seen / (all || 1);
}

// How high the upper edge of the doors is along the car. Toward the windscreen it comes down to the bonnet, so that both
// read as one line.
function replayCabinBelt(x) {
  const t = Math.max(0, Math.min(1, (x - .07) / .17));
  return .216 - .027 * t * t * (3 - 2 * t);
}

// The display under the cowl: how high its lower and its upper edge are, half its width, where it stands and how far it leans.
const replayCabinCluster = { low: .1705, high: .2, half: .0265, near: .117, lean: .006 };

// What is printed on the plates of the dash: the picture of all of them, and the place of each on it, as left, top, width
// and height. The logos on the lid keep to its right, where no bar of the cage lies between them and the camera.
const replayCabinFittings = { wide: 1024, tall: 256, places: { lid: [4, 4, 1016, 139], keys: [4, 148, 170, 104], battery: [182, 148, 88, 104], switches: [278, 148, 222, 104], shifter: [508, 148, 76, 104], pedal: [592, 148, 104, 104], gas: [704, 148, 48, 104] }, logos: [['smileWhite', 440, 330], ['mrdOrange', 790, 230]] };
// The lid of the glove box, from its upper left corner around.
const replayCabinLid = [[.1156, .159, -.1855], [.1156, .159, -.0835], [.1156, .145, -.0835], [.1156, .145, -.1855]];
// Puts a plate with its print into a mesh, told from its upper left corner around.
function putReplayCabinPlate(mesh, name, corners) {
  const { wide, tall, places: { [name]: [left, top, width, height] } } = replayCabinFittings, first = mesh.values.length;
  mesh.flat(corners, replayCabinStuff.fitting);
  for (let k = first; k < mesh.values.length; k += mesh.stride) {
    mesh.values[k + 6] = (left + mesh.values[k + 6] * width) / wide;
    mesh.values[k + 7] = (top + mesh.values[k + 7] * height) / tall;
  }
}
function paintReplayCabinFittings(ctx) {
  const { wide, tall, places, logos } = replayCabinFittings;
  ctx.clearRect(0, 0, wide, tall);
  const plate = (name, draw) => { const [x, y, w, h] = places[name]; ctx.save(); ctx.translate(x, y); draw(w, h); ctx.restore(); };
  const disc = (x, y, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); };
  const bolts = (w, h, r = 4.5, off = 9) => { for (const x of [off, w - off]) for (const y of [off, h - off]) { disc(x, y, r, '#a9adb2'); disc(x, y, r * .5, '#2b2e31'); } };
  const write = (said, x, y, size, color = '#d9dee2') => { ctx.fillStyle = color; ctx.font = `700 ${size}px ui-sans-serif, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillText(said, x, y); };
  plate('lid', (w, h) => {
    bolts(w, h, 7, 15);
    for (const [name, x, size] of logos) paintReplayLogo(ctx, name, x, h / 2, size);
  });
  plate('switches', (w, h) => { for (const x of [9, w - 9]) { disc(x, h - 9, 4.5, '#a9adb2'); disc(x, h - 9, 2.2, '#2b2e31'); } ['IGN', 'FUEL', 'FAN', 'PUMP', 'AUX'].forEach((name, i) => write(name, w * (.102 + i * .2), 24, 14)); });
  plate('keys', (w, h) => {
    ctx.fillStyle = '#0d0f11'; ctx.fillRect(0, 0, w, h);
    const colors = ['#ff4d3a', '#38d6a4', '#38d6a4', '#ffc25d', '#dfe8ec', '#5cb8ff', '#dfe8ec', '#ffc25d', '#dfe8ec', '#38d6a4', '#dfe8ec', '#5cb8ff'];
    ['START', 'FAN 1', 'FAN 2', 'LIGHT', 'MAP', 'RAIN', 'RADIO', 'HORN', 'WIPER', 'COOL', 'LOG', 'PIT'].forEach((name, i) => {
      const x = 6 + i % 4 * (w - 8) / 4, y = 6 + Math.floor(i / 4) * (h - 8) / 3;
      ctx.fillStyle = '#24282c'; ctx.fillRect(x, y, (w - 8) / 4 - 4, (h - 8) / 3 - 4);
      ctx.fillStyle = colors[i]; ctx.fillRect(x + 5, y + 4, (w - 8) / 4 - 14, 3);
      write(name, x + (w - 8) / 8 - 2, y + 21, 10);
    });
  });
  plate('battery', (w, h) => {
    ctx.fillStyle = '#c9a92b'; ctx.fillRect(0, 0, w, h);
    disc(w / 2, h * .62, 31, '#15171a');
    write('BATTERY', w / 2, 15, 15, '#15171a'); write('ON', 13, h * .64, 12, '#15171a'); write('OFF', w - 13, h * .64, 12, '#15171a');
  });
  plate('shifter', (w, h) => bolts(w, h, 3.4, 7));
  // The pedals: worn metal with rows of holes.
  for (const [name, wide_, high] of [['pedal', 4, 4], ['gas', 2, 5]]) plate(name, (w, h) => {
    ctx.fillStyle = '#7d8286'; ctx.fillRect(-4, -4, w + 8, h + 8);
    for (let i = 0; i < wide_; i++) for (let k = 0; k < high; k++) disc((i + .5) * w / wide_, (k + .5) * h / high, 6.5, '#1a1c1e');
  });
}

// Everything that keeps its place in the cabin.
function buildReplayCabin() {
  const mesh = createReplayCabinMesh(), { shell, cage, flock, suede, metal, carbon, suit, rubber, screen, helmet, belt, mark, visor, gauge, mirror, wing, vinyl, cluster, fitting, anodized } = replayCabinStuff;
  const { add } = replayVector, mix = (a, b, t) => a + (b - a) * t;
  // The bare shell in the color of the car: floor, tunnel, doors, sills, pillars, the roof and the wall behind.
  mesh.sheet((u, v) => [mix(-.36, .2, u), .034 + .004 * Math.max(0, Math.cos(v * 40)) * (u < .9), mix(-.2, .2, v)], 5, 26, shell);
  mesh.sheet((u, v) => { const t = v * Math.PI; return [mix(-.36, .16, u), .036 + .052 * Math.min(1, Math.sin(t) * 1.7), -.014 - Math.cos(t) * .034]; }, 3, 9, shell);
  for (const side of [-1, 1]) {
    // The inner skin of the door is cut out, and what is left bends in toward the sill.
    mesh.sheet((u, v) => { const x = mix(-.36, .24, u ** .6); return [x, mix(.03, replayCabinBelt(x), v), side * (.198 + .008 * Math.sin(v * Math.PI))]; }, 8, 5, shell);
    mesh.sheet((u, v) => { const x = mix(-.36, .245, u ** .6); return [x, replayCabinBelt(x) + .008 * Math.sin(v * Math.PI) * (1 - .6 * u ** 6), side * mix(.198, .224 - .014 * u ** 6, v)]; }, 8, 2, rubber);
    mesh.sheet((u, v) => { const t = v * Math.PI / 2; return [mix(-.36, .14, u), .034 + .034 * Math.cos(t), side * (.202 - .042 * Math.sin(t))]; }, 4, 6, shell);
    // The pillars of the windscreen, and those behind the doors.
    mesh.tube([[.25, .187, side * .2], [.142, .2634, side * .193], [.052, .3133, side * .176]], () => [.0085, .011], shell, { sides: 7 });
    mesh.sheet((u, v) => [mix(-.33, -.262, u) + v * .012, mix(.21, .3133, v), side * mix(.204, .172, v)], 3, 4, shell);
    mesh.tube([[-.33, .3111, side * .172], [-.1, .3149, side * .177], [.052, .3133, side * .176]], .009, shell, { sides: 6 });
    // The door bars cross, and a net of shade lies behind them.
    mesh.tube([[-.286, .066, side * .184], [.135, .185, side * .184]], .0062, cage, { sides: 8 });
    mesh.tube([[-.286, .19, side * .186], [.135, .07, side * .186]], .0062, cage, { sides: 8 });
    // The cage: the leg along the pillar, the bar over the door, the hoop behind, and plates where they meet.
    mesh.tube([[.15, .036, side * .183], [.168, .2, side * .186], [.112, .2634, side * .178], [.042, .3046, side * .163], [-.02, .3068, side * .163]], .0068, cage, { sides: 9, steps: 12 });
    mesh.tube([[-.02, .3068, side * .163], [-.285, .3068, side * .163]], .0068, cage, { sides: 9 });
    mesh.tube([[-.285, .3068, side * .163], [-.42, .12, side * .14]], .0062, cage, { sides: 7 });
    mesh.tube([[.135, .185, side * .184], [.166, .2, side * .186]], .0062, cage, { sides: 7 });
    mesh.flat([[.04, .3035, side * .163], [-.005, .3057, side * .163], [.02, .3046, side * .118], [.036, .3046, side * .13]], cage);
    // Padding where a helmet could hit.
    mesh.tube([[-.2, .3068, side * .163], [-.06, .3068, side * .163]], .0115, rubber, { sides: 8, capped: true });
    mesh.tube([[-.285, .036, side * .183], [-.287, .2244, side * .183], [-.286, .2894, side * .176], [-.285, .3068, side * .15], [-.285, .3079, 0]], .0068, cage, { sides: 8, steps: 9 });
  }
  mesh.tube([[.042, .3052, -.163], [.044, .3068, 0], [.042, .3052, .163]], .0068, cage, { sides: 8, steps: 5 });
  mesh.tube([[-.285, .3068, -.16], [-.29, .05, .17]], .0062, cage, { sides: 7 });
  mesh.tube([[-.285, .222, -.183], [-.285, .222, .183]], .0062, cage, { sides: 7 });
  // The roof, with its ribs.
  mesh.sheet((u, v) => [mix(-.36, .055, u), .316 - .003 * Math.max(0, Math.sin(u * 30)) - .012 * (2 * v - 1) ** 4, mix(-.18, .18, v)], 18, 4, shell);
  mesh.sheet((u, v) => [mix(.044, .062, v), mix(.3182, .3049, v), mix(-.186, .186, u)], 2, 1, shell);
  for (const side of [-1, 1]) mesh.sheet((u, v) => [mix(-.37, .066, u), mix(.3171, .3046, v), side * mix(.166, .183, v)], 2, 1, shell);
  mesh.sheet((u, v) => [-.362, mix(.03, .2298, v), mix(-.2, .2, u)], 6, 4, shell);
  // The band along the top of the windscreen, and the rubber at its foot.
  mesh.sheet((u, v) => { const t = mix(0, .075, v); return [.058 + t * .17, .3111 - t * .101, mix(-.178, .178, u)]; }, 1, 1, mark, undefined, [1, 1]);
  mesh.tube([[.248, .1845, -.203], [.264, .1845, 0], [.248, .1845, .203]], .0035, rubber, { sides: 6, steps: 6 });
  // The sheet between the windscreen and the bonnet, from one side of the car to the other. The bonnets of the cars lie at
  // different heights: it reaches under the high ones, and leads over to the low ones.
  mesh.sheet((u, v) => { const z = mix(-.212, .212, u); return [mix(.236, .35, v), .1875 - .014 * v - .03 * Math.max(0, v - .8) * 5 * v - .012 * Math.abs(z / .212) ** 8, z]; }, 10, 5, shell);
  // The dash keeps the shape it left the factory with. Its top is flocked against the glare. It rolls over into a face of
  // grained vinyl, which steps back halfway down and goes in under itself at the knees.
  const curve = line => share => {
    const s = Math.min(line.length - 1 - 1e-6, share * (line.length - 1)), i = Math.floor(s), k = s - i, p = n => line[Math.max(0, Math.min(line.length - 1, n))];
    return [0, 1].map(axis => .5 * (2 * p(i)[axis] + (p(i + 1)[axis] - p(i - 1)[axis]) * k + (2 * p(i - 1)[axis] - 5 * p(i)[axis] + 4 * p(i + 1)[axis] - p(i + 2)[axis]) * k * k + (3 * p(i)[axis] - p(i - 1)[axis] - 3 * p(i + 1)[axis] + p(i + 2)[axis]) * k ** 3));
  };
  const across = (line, from, to, wide, tall, stuff) => { const at = curve(line); mesh.sheet((u, v) => [...at(v), mix(from, to, u)], wide, tall, stuff); };
  across([[.252, .179], [.19, .192], [.135, .2015]], -.198, .198, 8, 4, flock);
  for (const [from, to] of [[-.198, .036], [.136, .198]]) across([[.135, .2015], [.119, .2012], [.1095, .196], [.107, .187], [.1085, .168]], from, to, from < 0 ? 5 : 2, 7, vinyl);
  across([[.1085, .168], [.1165, .1645], [.1185, .14], [.137, .124]], -.198, .198, 5, 5, vinyl);
  mesh.sheet((u, v) => [mix(.19, .2, v), mix(.034, .15, v), mix(-.2, .2, u)], 6, 4, shell);
  mesh.tube([[.15, .129, -.186], [.15, .129, .186]], .0066, cage, { sides: 8 });
  // The cowl before the driver, like an arch that runs out into the top of the dash, and the hollow under it.
  const arch = (turn, low, high, half) => [low + (high - low) * Math.sin(turn) ** .62, .086 - Math.sign(Math.cos(turn)) * Math.abs(Math.cos(turn)) ** .62 * half];
  mesh.sheet((u, v) => { const [y, z] = arch(u * Math.PI, .164, mix(.2165, .19, v ** 1.6), .051); return [mix(.0965, .195, v), y, z]; }, 16, 3, vinyl);
  mesh.sheet((u, v) => { const [y, z] = arch(u * Math.PI, .1655, .214, .0485); return [mix(.0965, .131, v), y, z]; }, 18, 1, flock, [.09, .186, .086]);
  mesh.flat([[.131, .216, .036], [.131, .216, .136], [.131, .164, .136], [.131, .164, .036]], flock);
  mesh.flat([[.0965, .1655, .036], [.0965, .1655, .136], [.131, .1655, .136], [.131, .1655, .036]], vinyl, [.1, .3, .086]);
  mesh.flat([[.0965, .1655, .036], [.0965, .1655, .136], [.117, .163, .136], [.117, .163, .036]], vinyl, [.05, .1, .086]);
  mesh.tube(Array.from({ length: 19 }, (_, i) => { const [y, z] = arch(i / 18 * Math.PI, .1645, .2153, .0498); return [.0965, y, z]; }), .0017, vinyl, { sides: 4, steps: 18, flat: [1, 0, 0] });
  // The display under the cowl: half a round, in a case of its own.
  const { low, high, half, near, lean } = replayCabinCluster, dome = share => .3 + .7 * Math.max(0, 1 - Math.abs(share) ** 2.6) ** (1 / 2.6);
  const on = (side, up, off = 0) => [near + lean * up - off, mix(low, high, up), .086 + side * half];
  mesh.sheet((u, v) => { const side = (u - .5) * 2.1; return on(side, mix(-.06, 1.05 * dome(side / 1.05), v), -.0006); }, 12, 1, rubber);
  mesh.tube([...Array.from({ length: 13 }, (_, i) => { const side = -Math.cos(i / 12 * Math.PI) * 1.04; return on(side, 1.04 * dome(side / 1.04)); }), on(1.04, -.05), on(-1.04, -.05), on(-1.04, .3)], .0016, rubber, { sides: 4, steps: 15, flat: [1, 0, 0] });
  mesh.flat([on(-1, 1), on(1, 1), on(1, 0), on(-1, 0)], cluster);
  const { shift } = replayCabinLevers;
  // The middle: a stack that leads from the face of the dash down to the tunnel and on to the shift lever.
  const [inner, outer] = [-.004, -.070], stack = curve([[.1045, .172], [.1035, .164], [.0955, .128], [.0885, .098], [.07, .0925], [.0, .0915]]);
  mesh.sheet((u, v) => [...stack(v), mix(outer, inner, u)], 2, 12, vinyl);
  for (const z of [outer, inner]) mesh.sheet((u, v) => { const [x, y] = stack(v); return [mix(x, Math.max(x, .12), u), mix(y, x > .085 ? y : .05, u), z]; }, 1, 12, vinyl, [.05, .12, z < -.03 ? -9 : 9]);
  for (const z of [outer, inner]) mesh.sheet((u, v) => [mix(.12, .0, u), mix(.05, .0915, v), z], 1, 1, vinyl, [.05, .07, z < -.03 ? -9 : 9]);
  // What lies on the stack: a place on it, how far along it, and how far off it.
  const lies = (share, z, off) => { const [x, y] = stack(share), [a, b] = stack(share + .01), long = Math.hypot(a - x, b - y); return [x + (b - y) / long * off, y - (a - x) / long * off, z]; };
  const printed = (name, corners) => putReplayCabinPlate(mesh, name, corners);
  // The angle and the speed are let into the dash at the top of the stack, where both the driver and the camera read them.
  mesh.box([.1, .1698, -.0695], [.111, .2004, -.0065], vinyl, false);
  mesh.box([.0988, .1716, -.0673], [.101, .1988, -.0087], rubber, false);
  mesh.flat([[.0985, .1974, -.0645], [.0985, .1974, -.0115], [.0985, .173, -.0115], [.0985, .173, -.0645]], screen);
  // Below it a carbon plate with a row of plain switches, then a pad of keys, and beside that the main switch of the battery.
  const onStack = (name, from, to, left, right) => printed(name, [lies(from, left, .0008), lies(from, right, .0008), lies(to, right, .0008), lies(to, left, .0008)]);
  onStack('switches', .215, .37, -.0665, -.0075);
  onStack('keys', .41, .56, -.0665, -.0285);
  onStack('battery', .41, .56, -.0265, -.0065);
  mesh.tube([lies(.503, -.0165, 0), lies(.503, -.0165, .004)], .0044, rubber, { sides: 10, capped: true });
  mesh.tube([lies(.478, -.0165, .0062), lies(.528, -.0165, .0062)], share => [.0028, .0016], anodized, { sides: 6, capped: true, flat: [-1, .3, 0] });
  for (let i = 0; i < 5; i++) {
    const z = -.0605 + i * .0118, tip = lies(.312 + (i % 2 ? -.020 : .026), z, .0105);
    mesh.tube([lies(.312, z, 0), lies(.312, z, .003)], .0034, metal, { sides: 7, capped: true });
    mesh.tube([lies(.312, z, .003), tip], share => [.0010 + share * .0008, .0010 + share * .0008], metal, { sides: 6, capped: true });
  }
  // The boot of the shift lever comes out of a plate.
  onStack('shifter', .80, .995, -.056, -.007);
  mesh.tube(Array.from({ length: 19 }, (_, i) => { const a = i / 18 * 2 * Math.PI; return [.037 + Math.cos(a) * .0172, .0934, shift[0][2] + Math.sin(a) * .0172]; }), .0011, metal, { sides: 4, steps: 18 });
  // Three round gauges in a row on top of it, each in a cup, on one foot.
  mesh.box([.1, .2, -.066], [.112, .2045, -.010], rubber, false);
  for (let i = 0; i < 3; i++) {
    const z = -.061 + i * .023, y = .2128, r = .0098;
    mesh.tube([[.116, y, z], [.0945, y, z]], .0107, rubber, { sides: 12 });
    mesh.tube([[.0955, y, z], [.0935, y, z]], share => [.0109 - share * .0009, .0109 - share * .0009], metal, { sides: 12 });
    // Each has a whole number of its own in the first share, and keeps clear of the next one's.
    const first = mesh.values.length;
    mesh.flat([[.098, y + r, z - r], [.098, y + r, z + r], [.098, y - r, z + r], [.098, y - r, z - r]], gauge);
    for (let k = first; k < mesh.values.length; k += mesh.stride) mesh.values[k + 6] = i + .002 + mesh.values[k + 6] * .996;
  }
  // The vents: a frame, the dark behind it, and the slats.
  for (const [from, to] of [[-.186, -.134], [-.128, -.080], [.148, .186]]) {
    mesh.box([.1048, .1735, from], [.112, .1925, to], vinyl, false);
    mesh.flat([[.1046, .1908, from + .002], [.1046, .1908, to - .002], [.1046, .1752, to - .002], [.1046, .1752, from + .002]], rubber);
    for (let i = 0; i < 4; i++) mesh.sheet((u, v) => [mix(.1034, .1046, v), .1772 + i * .0037 + v * .0016, mix(from + .002, to - .002, u)], 1, 1, vinyl);
  }
  // The lid of the glove box is a flat plate now.
  mesh.box([.1158, .1435, -.187], [.12, .1605, -.082], vinyl, false);
  printed('lid', replayCabinLid);
  // The rest for the left foot, beside the clutch.
  mesh.flat([[.166, .090, .030], [.166, .090, .048], [.136, .040, .048], [.136, .040, .030]], vinyl);
  for (const z of [.030, .048]) mesh.flat([[.166, .090, z], [.192, .090, z], [.192, .036, z], [.136, .040, z]], vinyl, [.15, .06, z < .03 ? -9 : 9]);
  mesh.flat([[.166, .090, .030], [.166, .090, .048], [.192, .090, .048], [.192, .090, .030]], vinyl);
  // The control unit on the wall of the footwell, with its fins, its plug and its looms: one up into the dash, one along the tunnel.
  mesh.box([.158, .046, -.165], [.192, .078, -.098], metal, false);
  for (let i = 0; i < 4; i++) mesh.box([.1555, .050 + i * .0068, -.161], [.158, .0522 + i * .0068, -.114], metal, false);
  mesh.box([.152, .051, -.110], [.158, .074, -.101], rubber, false);
  for (const loom of [[[.153, .070, -.105], [.138, .082, -.098], [.132, .106, -.088], [.134, .130, -.080]], [[.153, .056, -.105], [.132, .050, -.095], [.09, .044, -.083], [.03, .043, -.079], [-.05, .043, -.078]]]) {
    mesh.tube(loom, .0032, rubber, { sides: 6, steps: 8 });
    for (const [a, b] of [[loom[1], loom[2]], [loom[2], loom[3]]]) { const at = t => a.map((value, k) => mix(value, b[k], t)); mesh.tube([at(.02), at(.09)], .0037, belt, { sides: 6 }); }
  }
  // The mirror hangs from the bar over the windscreen.
  const { x: glass, y: height, z: middle, tall, wide } = replayCabinMirror;
  mesh.box([glass + .0006, height - tall / 2 - .0016, middle - wide / 2 - .0016], [glass + .008, height + tall / 2 + .0016, middle + wide / 2 + .0016], rubber);
  mesh.flat([[glass, height + tall / 2, middle - wide / 2], [glass, height + tall / 2, middle + wide / 2], [glass, height - tall / 2, middle + wide / 2], [glass, height - tall / 2, middle - wide / 2]], mirror);
  mesh.tube([[glass + .005, height + .006, middle], [.042, .3057, middle]], .003, metal, { sides: 7 });
  // The mirrors on the doors, each turned a little in toward the driver: a cup in the color of the car on a black foot.
  for (const side of [-1, 1]) {
    const { at: [x, y, z], wide: across, tall: high, deep } = replayCabinWing, middle = [x, y, side * z];
    const back = replayVector.unit([.93, -.14, side * .33]), aside = replayVector.unit([-back[2], 0, back[0]]), over = replayVector.cross(aside, back);
    const on = (a, b, c = 0) => middle.map((value, i) => value + aside[i] * a + over[i] * b + back[i] * c);
    const w = across / 2, h = high / 2, round = value => Math.sign(value) * Math.sqrt(Math.abs(value));
    mesh.flat([on(-w, h), on(w, h), on(w, -h), on(-w, -h)], wing);
    mesh.sheet((u, v) => {
      const turn = u * 2 * Math.PI, size = 1.05 * Math.sqrt(Math.max(0, 1 - v ** 3));
      return on(round(Math.cos(turn)) * w * size, round(Math.sin(turn)) * h * size, deep * v - .0012);
    }, 16, 2, shell);
    mesh.tube([[x + .006, replayCabinBelt(x + .006) + .001, side * .206], on(-side * across * .2, -high * .34, deep * .5)], share => [.0042 - .001 * share, .007 - .002 * share], rubber, { sides: 7 });
  }
  // The bare column, and the coupling in red metal that lets the wheel come off it.
  const { at: hub, out } = replayCabinWheel;
  for (const [from, to, radius, stuff] of [[-.088, -.066, .0095, rubber], [-.066, -.045, .0055, metal], [-.046, -.037, .0122, anodized], [-.037, -.033, .0098, metal], [-.033, -.027, .0122, anodized], [-.027, -.020, .0088, metal]]) {
    mesh.tube([add(hub, out, from), add(hub, out, to)], radius, stuff, { sides: 14, capped: radius > .009 });
  }
  // The shift lever, and the long hydraulic handbrake beside it with its cylinder.
  const { brake } = replayCabinLevers, beside = brake[0][2];
  mesh.tube([[.037, .088, shift[0][2]], [.0365, .097, shift[0][2]], [.0355, .109, shift[0][2]]], share => { const r = .0165 - .0125 * share ** .7 + .0009 * Math.sin(share * 22); return [r, r]; }, suede, { sides: 8, steps: 5 });
  mesh.box([-.03, .084, beside - .009], [.07, .092, beside + .009], metal);
  mesh.tube([[.056, .106, beside], [-.02, .1, beside]], .0055, metal, { sides: 8, capped: true });
  mesh.tube([[-.02, .1, beside], [-.06, .092, beside], [-.13, .06, .0]], .0016, metal, { sides: 5, steps: 5 });
  // The fire bottle lies on the floor of the other side.
  mesh.tube([[.07, .066, -.15], [-.06, .066, -.15]], share => { const r = .021 * Math.min(1, Math.sqrt(Math.min(share, 1 - share) * 6 + .12)); return [r, r]; }, helmet, { sides: 12, steps: 8, capped: true });
  for (const x of [.035, -.025]) mesh.tube([[x, .066, -.15], [x - .005, .066, -.15]], .0222, metal, { sides: 12 });
  // The bucket seat: a shell that holds the driver at the hips and the ribs. It ends below the shoulders, or it would stand
  // between the camera and the arms.
  mesh.sheet((u, v) => {
    const a = (u - .5) * 2, wing = Math.abs(a) ** 4, wide = .046 + .007 * Math.sin(v * 9) ** 2 - .014 * Math.max(0, v - .82) * 5;
    return [-.086 - v * .034 + wing * mix(.05, .016, v), .07 + v * .125, .086 + a * wide];
  }, 10, 8, suede, [.3, .3, .086], [1, 4]);
  mesh.sheet((u, v) => {
    const a = (u - .5) * 2, wing = Math.abs(a) ** 4, wide = .049 + .007 * Math.sin(v * 9) ** 2 - .014 * Math.max(0, v - .82) * 5;
    return [-.093 - v * .034 + wing * mix(.052, .018, v), .068 + v * .13, .086 + a * wide];
  }, 10, 8, carbon, [-.6, .3, .086], [18, 48]);
  mesh.sheet((u, v) => { const a = (u - .5) * 2; return [mix(-.088, .022, v), .066 + Math.abs(a) ** 4 * .04 + v * .012, .086 + a * .05]; }, 8, 3, suede, [0, 1, .086], [1, 2]);
  return mesh;
}

const replayCabinHelmet = { at: [-.084, .257, .086], size: [.0335, .0325, .029] };
// What is printed on the driver, laid flat on one picture: the two sleeves, the two legs, the body and the helmet. `at` is where
// each lies, as left, top, width and height. Cloth is `long` along its limb and `round` about it, in the measures of the
// cabin, and is laid with the limb to the right and the way about it downward. The helmet is laid as a map, seen from outside, from the front
// over its left side, the back and the right side to the front again; `high` is its upper edge in radians. A logo is told by its
// name, where its middle is, along and as a share of the way around, or for the helmet around and in radians up, how wide
// it is, and how far it is turned.
// Each lies where nothing of the car, the belts or the driver covers it, and where the cloth does not bend under it.
// On the left side of a leg, which is seen with the foot to the left, a logo is turned over to be read.
const replayCabinWraps = {
  wide: 2048, tall: 1024,
  left: { at: [8, 504, 560, 248], long: .14, round: .072, logos: [['smileBand', .119, .125, .040, 0], ['laboBar', .1185, .337, .036, 0], ['mrd', .111, .971, .036, 0], ['hrd', .037, .097, .026, -90],
    ['zero', .051, .097, .024, -90], ['mrdOrange', .063, .097, .026, -90], ['ball', .073, .097, .0084, -90], ['labo', .071, .375, .0084, -90]] },
  right: { at: [8, 768, 560, 248], long: .14, round: .072, logos: [['mrd', .119, .125, .036, 180], ['smileBand', .113, .819, .0309, 180], ['smileWhite', .117, .431, .0334, 180], ['labo', .035, .208, .0162, -90], ['hrd', .061, .183, .024, -90],
    ['mrdOrange', .071, .121, .0131, -90], ['smile', .049, .597, .042, 180], ['laboBar', .049, .736, .036, 180], ['smileWhite', .049, .431, .0325, 180]] },
  leftLeg: { at: [584, 504, 420, 512], long: .16, round: .104, logos: [['hrd', .069, .010, .0164, 90], ['laboBar', .069, .298, .034, 0], ['smileWhite', .065, .163, .036, 0], ['smileWhite', .131, .163, .046, 0],
    ['smileBand', .133, .971, .046, 0], ['mrdOrange', .131, .837, .040, 180], ['laboBar', .131, .298, .038, 0], ['smile', .1405, .567, .036, 180], ['mrd', .1395, .413, .0326, 0]] },
  rightLeg: { at: [1020, 504, 420, 512], long: .16, round: .104, logos: [['hrd', .069, .047, .0182, 90], ['mrd', .057, .106, .028, 90], ['smileBand', .047, .087, .0266, 90], ['smile', .065, .317, .040, 0], ['laboBar', .067, .702, .034, 180], ['smileWhite', .065, .894, .036, 0],
    ['smileWhite', .131, .894, .046, 0], ['smileBand', .131, .067, .046, 0], ['mrdOrange', .131, .202, .040, 0], ['laboBar', .131, .740, .040, 180], ['smile', .131, .394, .044, 0], ['mrd', .141, .606, .0361, 180]] },
  body: { at: [1456, 504, 440, 512], long: .137, round: .225, logos: [['smileBand', .117, .5, .0361, 90], ['ball', .097, .004, .015, 90], ['mrd', .085, .004, .016, 90], ['laboBar', .077, .004, .016, 90], ['hrd', .067, .004, .015, 90], ['zero', .057, .004, .015, 90],
    ['smileWhite', .099, .270, .022, 90], ['mrdOrange', .1085, .295, .0209, 90], ['smileBand', .101, .730, .024, 90], ['mrd', .087, .748, .0195, 90], ['laboBar', .080, .753, .0186, 90], ['hrd', .063, .801, .018, 90]] },
  rightGlove: { at: [1912, 504, 128, 248], long: .030, round: .063, logos: [['mrdOrange', .010, .25, .0115, -90], ['ballWhite', .019, .25, .0085, -90]] },
  // The left glove is the right one in a mirror, and so is what is printed on it, or it could not be read.
  leftGlove: { at: [1912, 768, 128, 248], long: .030, round: .063, mirrored: true, logos: [['mrdOrange', .010, .25, .0115, -90], ['ballWhite', .019, .25, .0081, -90]] },
  // The places next to the visor come first to the camera over the shoulder.
  helmet: { at: [8, 8, 2032, 480], high: .90, logos: [
    ...[[1, 0], [-1, 1]].flatMap(([way, from]) => [
      ['mrdOrange', .230, .67, .80, 0], ['ball', .340, .66, .25, 0], ['smileBand', .234, .36, 1.05, 0], ['zero', .368, .36, .50, 0],
      ['laboBar', .198, .09, .62, 0], ['hrd', .300, .075, .46, 0], ['mrd', .385, .07, .48, 0], ['smile', .230, -.165, .94, 0], ['laboBar', .368, -.165, .60, 0],
      ['smileWhite', .235, -.435, .98, 0], ['mrdOrange', .372, -.435, .44, 0]].map(([name, around, ...rest]) => [name, from + way * around, ...rest])),
    ['labo', .5, .50, .52, 0], ['zero', .5, .09, .52, 0], ['smile', .5, -.165, .80, 0], ['ballWhite', .5, -.435, .20, 0], ['smile', 0, .62, .90, 0]] },
};
// Below this the helmet is navy, with a thin line of orange above.
const replayCabinHelmetBand = -.30;
function paintReplayCabinWraps(ctx) {
  const { wide, tall, ...wraps } = replayCabinWraps;
  ctx.clearRect(0, 0, wide, tall);
  const drawings = Object.fromEntries(Object.entries(replayCabinLogoShapes).map(([name, logo]) => {
    const fade = ctx.createLinearGradient(0, 0, 0, logo.tall);
    for (const [at, color] of replayCabinLogoFade) fade.addColorStop(at, color);
    const paint = color => color === 'fade' ? fade : color;
    return [name, { ...logo, shapes: logo.shapes.map(([fill, path, line, width]) => ({ fill: paint(fill), path: new Path2D(path), line, width })) }];
  }));
  for (const { at: [left, top, width, height], long, round, high, mirrored, logos } of Object.values(wraps)) {
    ctx.save();
    // A little more than the wrap itself, so that the smaller copies of the picture have something to take at its edges.
    ctx.beginPath(); ctx.rect(left - 6, top - 6, width + 12, height + 12); ctx.clip();
    const radian = width / (2 * Math.PI);
    if (!long) {
      const edge = top + (high - replayCabinHelmetBand) * radian;
      ctx.fillStyle = '#f39838'; ctx.fillRect(left - 6, edge - 7, width + 12, 7);
      ctx.fillStyle = '#1a2456'; ctx.fillRect(left - 6, edge, width + 12, height);
    }
    for (const [name, a, b, size, turn] of logos) {
      const logo = drawings[name], scale = size / logo.wide;
      // What goes over the edge where a wrap closes comes in again on the other side.
      for (const again of [-1, 0, 1]) {
        ctx.save();
        if (long) { ctx.translate(left + a / long * width, top + (b + again) * height); ctx.scale(width / long, height / round); }
        else { ctx.translate(left + (a + again) * width, top + (high - b) * radian); ctx.scale(radian / Math.cos(b), radian); }
        ctx.scale(1, mirrored ? -1 : 1); ctx.rotate(turn * Math.PI / 180); ctx.scale(scale, scale); ctx.translate(-logo.wide / 2, -logo.tall / 2);
        for (const { fill, path, line, width } of logo.shapes) {
          if (fill) { ctx.fillStyle = fill; ctx.fill(path); }
          if (line) { ctx.strokeStyle = line; ctx.lineWidth = width; ctx.stroke(path); }
        }
        ctx.restore();
      }
    }
    ctx.restore();
  }
}

// The mirrors on the doors: the middle of the glass, and its size.
const replayCabinWing = { at: [.176, .24, .239], wide: .041, tall: .026, deep: .017 };
// The mirror: where its glass is, and how large. The picture in it has the same shape.
const replayCabinMirror = { x: .032, y: .2885, z: -.004, wide: .068, tall: .0174, pixels: [320, 82] };

// Where the needles of the gauges stand, as shares of their way: the boost, the warmth of the water and the pressure of the
// oil. Nothing of this was measured. It follows from how hard the car works: a slide is driven with the throttle open.
function replayCabinNeedles({ kmh, slip }) {
  const work = Math.min(1, slip / 45), fast = Math.min(1, kmh / 90);
  return [.12 + .66 * work * (.4 + .6 * fast) + .08 * fast, .52, .30 + .30 * fast + .16 * work];
}

// How fast the engine turns, by the speed and the gear, and more while the wheels spin in a slide. This was not measured
// either. With the clutch down the engine runs free, and goes where the throttle has it. The display shows it as a row of bars up to
// the most.
const replayCabinMostRevs = 9000, replayCabinBars = 24;
function replayCabinRevs({ kmh, slip, gear, clutch = 0, gas = 0 }) {
  return Math.max(1100, Math.min(8400, kmh * (gear > 2 ? 72 : 98) + 2600 * Math.min(1, slip / 45) * Math.min(1, kmh / 20) + clutch * (gas - .35) * 2600));
}

// The picture of all the dials: the display of the angle, the three gauges under it, and the display under the cowl.
const replayCabinPanel = { wide: 256, screen: 118, gauges: 88, tall: 348 };

// The shift lever, which moves by itself.
function buildReplayCabinShift() {
  const mesh = createReplayCabinMesh(), { metal } = replayCabinStuff, { shift } = replayCabinLevers;
  mesh.tube(shift, .0027, metal, { sides: 7 });
  mesh.ball(shift[1], [.0082, .0092, .0082], metal, 12, 8);
  return mesh;
}
// The handbrake, which moves by itself: a flat bar of bright metal with a rounded end and a row of holes through it, which
// the shader cuts. It is pulled along its broad way, so that its edge is toward the driver and its holes go from side to side.
const replayCabinBar = { wide: .0112, thick: .0030, holes: 11 };
function replayCabinBarLong() {
  const { add } = replayVector, [foot, below, top] = replayCabinLevers.brake;
  return Math.hypot(...add(add(top, add(top, below, -1), .12), foot, -1)) / replayCabinBar.wide;
}
function buildReplayCabinBrake() {
  const mesh = createReplayCabinMesh(), { add, cross, unit } = replayVector, { bar } = replayCabinStuff, { brake: [foot, below, top] } = replayCabinLevers;
  const { wide, thick } = replayCabinBar, half = wide / 2, end = add(top, add(top, below, -1), .12);
  const along = unit(add(end, foot, -1)), across = unit(cross(along, [0, 0, 1])), toward = cross(across, along), long = Math.hypot(...add(end, foot, -1));
  const place = (x, y, z) => add(add(add(foot, across, x), along, y), toward, z), middle = place(0, long / 2, 0);
  for (const side of [-1, 1]) mesh.sheet((u, v) => place((u - .5) * wide, v * long, side * thick / 2), 1, 8, bar, add(middle, toward, side * 9));
  // The edge goes up one side, around the end and down the other. It has no holes, which its place across tells.
  const rim = v => {
    const straight = long - half, way = v * (2 * straight + Math.PI * half);
    if (way < straight) return [-half, way];
    if (way > straight + Math.PI * half) return [half, 2 * straight + Math.PI * half - way];
    const turn = (way - straight) / half;
    return [-Math.cos(turn) * half, straight + Math.sin(turn) * half];
  };
  const first = mesh.values.length, stride = mesh.stride;
  mesh.sheet((u, v) => { const [x, y] = rim(v); return place(x, y, (u - .5) * thick); }, 1, 40, bar, middle, [0, 1]);
  // Seen from within, the edge would face inward: it faces out.
  for (let k = first; k < mesh.values.length; k += stride) for (const n of [3, 4, 5]) mesh.values[k + n] *= -1;
  return mesh;
}

// The panes: the windscreen, the plastic side windows of a race car with their openings, and the one behind.
function buildReplayCabinGlass() {
  const mesh = createReplayCabinMesh(), { glass } = replayCabinStuff, mix = (a, b, t) => a + (b - a) * t, inside = [-.1, .26, 0];
  mesh.flat([[.2633, .186, -.2], [.2633, .186, .2], [.0597, .3068, .178], [.0597, .3068, -.178]], glass, inside, [1, 1]);
  for (const side of [-1, 1]) mesh.sheet((u, v) => [-.268 + (.496 - .164 * v) * u, mix(replayCabinBelt(-.268 + .496 * u) - .0013, .3079, v), side * (.2 - .022 * v)], 8, 1, glass, inside, [1, 1]);
  mesh.flat([[-.362, .2298, -.17], [-.362, .2298, .17], [-.362, .3111, .16], [-.362, .3111, -.16]], glass, inside, [1, 1]);
  return mesh;
}

// The wheel in its own frame: along its side, up its face, and out toward the driver. The rim is wrapped in suede,
// its yellow mark at the top, and three drilled spokes lie deep behind it.
function buildReplayCabinWheel() {
  const mesh = createReplayCabinMesh(), { suede, metal, rubber, mark } = replayCabinStuff, { radius, thick } = replayCabinWheel;
  const ring = (from, to, r, stuff, steps) => {
    const places = Array.from({ length: steps + 1 }, (_, i) => { const a = from + (to - from) * i / steps; return [Math.sin(a) * radius, Math.cos(a) * radius, 0]; });
    mesh.tube(places, r, stuff, { sides: 8, steps, flat: [0, 0, 1] });
  };
  ring(.09, 2 * Math.PI - .09, thick, suede, 44);
  ring(-.092, .092, thick * 1.03, mark, 4);
  for (const angle of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const s = Math.sin(angle), c = Math.cos(angle), deep = -.012;
    for (const lift of [0, -.0008]) mesh.sheet((u, v) => {
      const r = .0072 + (radius - .0084) * v, w = (.0075 - .0031 * v + .0024 * v ** 6) * (u - .5) * 2, z = deep * (1 - v ** 1.6) + lift;
      return [s * r + c * w, c * r - s * w, z];
    }, 2, 6, metal, [0, 0, lift ? -9 : 9], [1, 1]);
    for (const r of [.018, .0252, .0318]) mesh.tube([[s * r, c * r, deep * (1 - (r / radius) ** 1.6) + .0004], [s * r, c * r, deep * (1 - (r / radius) ** 1.6) + .0007]], .0019 - (r - .018) * .018, rubber, { sides: 8, capped: true, flat: [1, 0, 0] });
  }
  mesh.tube([[0, 0, -.0204], [0, 0, -.0108]], .0099, metal, { sides: 18, capped: true, flat: [1, 0, 0] });
  mesh.tube([[0, 0, -.0108], [0, 0, -.0087]], .0059, rubber, { sides: 12, capped: true, flat: [1, 0, 0] });
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .3; mesh.tube([[Math.sin(a) * .0079, Math.cos(a) * .0079, -.0108], [Math.sin(a) * .0079, Math.cos(a) * .0079, -.0101]], .0009, rubber, { sides: 6, capped: true, flat: [1, 0, 0] }); }
  return mesh;
}

// Where the wrist is in the frame of a hand, and the way from there into the hand: out from the middle of the wheel, toward
// the driver, and along the rim to where the thumb points.
const replayCabinGrip = { wrist: [.0076, .0196, -.0212], way: [.18, -.50, .85] };

// The first finger of a hand that points: where it leaves the hand, the way it goes, and how long it is, in the frame of the hand.
const replayCabinFinger = { from: [.0083, .0021, .0084], way: [0, -.70, .714], long: .0240 };

// A gloved hand closed around the rim: out from the middle of the wheel, toward the driver, and along the rim to where
// the thumb points. The other hand is its mirror. A `pointing` one, of as many corners, has its first finger straight.
function buildReplayCabinHand(pointing = false) {
  const mesh = createReplayCabinMesh(), { glove } = replayCabinStuff;
  // The wrist lies under the hand, along the rim and only a little toward the driver, as an arm that comes from below has it.
  // From there it goes over the back of the hand to the knuckles. The glove fills the sleeve that ends at the wrist.
  mesh.ball(replayCabinGrip.wrist, [.0070, .0070, .0070], glove, 6, 4);
  mesh.tube([replayCabinGrip.wrist, [.0098, .0168, -.0148], [.0115, .0112, -.0074], [.0110, .0042, -.0005], [.0088, -.0022, .0012]],
    share => [.0070 + .0020 * Math.sin(share * 3) - .0014 * share, .0078 + .0046 * Math.sin(Math.min(1, share * 1.35) * Math.PI / 2)], glove, { sides: 9, steps: 7, flat: [1, .1, 0], capped: true, from: 2 });
  // Each finger goes around the rim from outside, over the side of the dash, to the inside.
  [[-.0094, .0028, 2.5], [-.0036, .0032, 2.75], [.0024, .0032, 2.75], [.0084, .0031, 2.6]].forEach(([along, thick, far]) => {
    const places = Array.from({ length: 6 }, (_, i) => { const a = .25 - (far + .25) * i / 5, r = replayCabinWheel.thick + thick * (1.05 + .5 * Math.max(0, 1 - i)); return [Math.cos(a) * r, Math.sin(a) * r, along * (1 - .04 * i)]; });
    if (pointing && along > .008) places.forEach((place, i) => place.splice(0, 3, ...replayCabinFinger.from.map((value, k) => value + replayCabinFinger.way[k] * replayCabinFinger.long * i / 5)));
    mesh.tube(places, share => { const r = thick * (1 - .16 * share + .1 * Math.cos(share * 19)); return [r, r]; }, glove, { sides: 6, steps: 7, capped: true, flat: [0, 0, 1] });
  });
  // The thumb lies on the side of the rim that faces the driver, and points along it.
  mesh.tube([[.0098, .0135, -.0086], [.0066, .0126, -.0010], [.0024, .0090, .0085], [.0004, .0072, .0170]], share => { const r = .0049 * Math.sqrt(1.04 - share ** 5) - .0008 * share; return [r, r]; }, glove, { sides: 7, steps: 7, capped: true });
  return mesh;
}

// How a hand lies in the cabin, as a frame of its own: out from the middle of the wheel, toward the driver, along the
// rim to where the thumb points, and its place. `which` is -1 for the left hand and 1 for the right.
function replayCabinHandPart(which, hand) {
  const part = replayCabinHeldPart(which, hand);
  return hand.press ? replayCabinPressPart(which, part, hand) : part;
}
// A hand on its way to the switch of the lamps, `press` of the way from where it is held: `at` names the switch. The finger goes to the
// side of it that it has to push, under a lever to push it up and over it to push it down, and goes along with it. `rising` is 1 on
// the one side and 0 on the other: between the two the finger goes around the end of the switch.
function replayCabinPressPart(which, part, { angle = 0, press, flip = 0, rising = 1, at = 'lever' }) {
  const { add, cross, dot, unit } = replayVector, { from, way, long } = replayCabinFinger;
  const [along, up] = [[1, -.10, .06 * which], [.10, 1, 0]].map(unit), high = unit(add(up, along, -dot(up, along)));
  // The way of the finger and the back of the hand, in the frame of the hand and in the cabin.
  const finger = unit(way), back = unit(add([1, 0, 0], finger, -finger[0])), own = [finger, back, cross(finger, back)], there = [along, high, cross(along, high).map(value => value * -which)];
  const turned = local => own.reduce((sum, axis, i) => add(sum, there[i], dot(local, axis)), [0, 0, 0]);
  const tip = add(add(replayCabinSwitchTip(flip, at), [-.0060 * Math.sin(rising * Math.PI), 0, 0]), replayCabinSwitches[at].push, .0042 * (1 - 2 * rising)), goal = add(tip, turned(add(from, way, long)), -1);
  const axis = i => part.slice(i * 4, i * 4 + 3), mixed = (a, b) => a.map((value, k) => value + (b[k] - value) * press);
  const points = unit(mixed(axis(2), turned([0, 0, 1]))), held = mixed(axis(1), turned([0, 1, 0])), toward = unit(add(held, points, -dot(held, points)));
  // It leaves the rim to the outside, and comes a little toward the driver on its way, as far as its switch asks for. From the top
  // of the rim, or from across it, the right hand passes before the wheel.
  const { around, before = 0 } = replayCabinSwitches[at], over = Math.max(0, Math.min(1, (.86 - Math.sin(angle) * which) / .6));
  const detour = add(around.map(value => value * Math.sin(press * Math.PI)), [-1, 0, 0], before * over * Math.sin(press ** 1.1 * Math.PI));
  return [...cross(toward, points).map(value => value * -which), 0, ...toward, 0, ...points, 0, ...add(mixed(axis(3), goal), detour), 1];
}
function replayCabinHeldPart(which, { angle, off, lever = 0, shift = 0, pull = 0, gear = -1 }) {
  const { add, cross, dot, unit } = replayVector, { at, up, out, side, radius } = replayCabinWheel;
  const away = add(side.map(value => value * Math.sin(angle)), up, Math.cos(angle));
  const thumb = add(side.map(value => value * -Math.cos(angle) * which), up, Math.sin(angle) * which);
  const place = add(add(add(at, away, radius), out, off * .011), away, off * .007);
  // Beside the wheel the wrist is below the hand and a little outside of it, more so on the right, where the arm comes
  // from the door. Over the top it comes beside the hand: the right hand hangs over the rim from a forearm that lies nearly
  // level, and the left one leans over from below.
  const mix = (a, b, share) => a.map((value, k) => value + (b[k] - value) * share), smooth = value => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
  const aside = Math.sin(angle) * which, tilt = -.62 + .70 * smooth((aside + .3) / 1.1), over = smooth(which > 0 ? (.95 - aside) / 1.1 : (.55 - aside) / .9);
  const least = (which > 0 ? .34 : .1) + .24 * Math.max(0, -Math.cos(angle)), share = least + ((which > 0 ? .8 : .95) - least) * over;
  const straight = add(thumb.map(value => value * Math.cos(tilt)), out, Math.sin(tilt));
  const points = unit(mix(straight, add(add(side.map(value => value * -which), out, which > 0 ? -.42 : -.42 + .34 * over), [0, 1, 0], which > 0 ? .12 : .12 + .2 * over), share));
  // On top the hand rolls around the rim, which lets the wrist down toward the driver.
  const roll = .6 * Math.max(0, Math.cos(angle)), back = add(out.map(value => value * Math.cos(roll)), away, -Math.sin(roll));
  const faces = unit(add(back, points, -dot(back, points))), outward = cross(faces, points).map(value => value * -which);
  if (!lever) return [...outward, 0, ...faces, 0, ...points, 0, ...place, 1];
  // On the handbrake the hand stands upright around the grip. On the shift lever it lies over the knob, the thumb toward the
  // driver's side. On its way to them, and from one to the other, it comes a little toward the driver.
  const [, below, top] = replayCabinLevers.brake, part = replayCabinBrakePart(pull), stands = unit(replayCabinMoved(part, add(top, below, -1), 0));
  const grip = replayCabinMoved(part, add(top, add(below, top, -1), .16)), knob = add(replayCabinMoved(replayCabinShiftPart(gear), replayCabinLevers.shift[1]), [-.001, .0045, 0]);
  const along = unit(mix(points, mix(stands, [.78, -.40, .62], shift), lever)), held = mix(faces, mix([-1, .25, 0], [-.55, .35, .8], shift), lever);
  const toward = unit(add(held, along, -dot(held, along)));
  const holds = add(mix(grip, knob, shift), [-.7, .7, 0], Math.sin(shift * Math.PI) * .012);
  return [...cross(toward, along), 0, ...toward, 0, ...along, 0, ...add(mix(place, holds, lever), [-1, .3, 0], Math.sin(lever * Math.PI) * .012), 1];
}
// The switches that lift the headlamps of a car that folds them away, each where the real car has it. `side` tells the hand for it, `at`
// is its place, `tip` the end of it that the finger meets, as it lies before it is moved, and `push` the way the finger pushes that. On its way
// there the hand goes `around` the rim of the wheel.
// A `lever` on the face of the dash beside the cowl, where the left hand finds it past the wheel. The hand that is at it just clears the handbrake beside it.
// It stands up while they are up. A `dial` in a case to the right of the cowl, turned to the right for them. And a broad `button`
// under the vent to the right of the column, which stays in while they are up.
const replayCabinSwitches = {
  lever: { side: -1, at: [.0960, .1880, .0220], tip: [-.0135, 0, 0], push: [0, 1, 0], around: [-.0050, .0030, -.0060], turn: .42 },
  dial: { side: 1, at: [.0950, .1995, .1445], tip: [-.0040, .0046, 0], push: [0, 0, 1], around: [-.0080, .0030, .0100], before: .052, turn: 1.05 },
  button: { side: 1, at: [.1040, .1860, .1470], tip: [-.0010, 0, 0], push: [0, 0, 0], around: [-.0120, .0030, .0185], before: .052, deep: .0014 },
};
// The one of them that switches the headlamps of every other car on, up, and off again, down.
const replayLightSwitch = 'lever';
// `flip` tells how far it is from where the lamps are folded away to where they are up, from 0 to 1.
function replayCabinSwitchPart(flip, name = 'lever') {
  const { at: [x, y, z], turn, deep } = replayCabinSwitches[name];
  // It goes in further than it stays, both ways.
  if (name === 'button') return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x + deep * (flip + .4 * Math.sin(flip * Math.PI)), y, z, 1];
  const angle = name === 'dial' ? turn * flip : turn * (1 - 2 * flip), c = Math.cos(angle), s = Math.sin(angle);
  return name === 'dial' ? [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, x, y, z, 1] : [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}
const replayCabinSwitchTip = (flip, name = 'lever') => replayCabinMoved(replayCabinSwitchPart(flip, name), replayCabinSwitches[name].tip);
function buildReplayCabinSwitchPlate(name = 'lever') {
  const mesh = createReplayCabinMesh(), { rubber, metal, anodized, vinyl, mark } = replayCabinStuff, { at: [x, y, z] } = replayCabinSwitches[name];
  if (name === 'lever') {
    mesh.box([x, y - .0120, z - .0090], [.108, y + .0120, z + .0090], rubber, false);
    mesh.tube([[x, y, z], [x - .0012, y, z]], .0064, anodized, { sides: 12, capped: true });
    mesh.tube([[x, y, z], [x - .0035, y, z]], .0040, metal, { sides: 8, capped: true });
  } else if (name === 'dial') {
    // The case stands on the dash, and the marks are where it is off and where the lamps are on.
    mesh.box([x + .0006, y - .0095, z - .0080], [.126, y + .0095, z + .0080], vinyl, false);
    mesh.tube([[x + .0008, y, z], [x - .0002, y, z]], .0070, rubber, { sides: 18, capped: true });
    for (const angle of [0, replayCabinSwitches.dial.turn]) mesh.tube([.0073, .0085].map(r => [x + .0002, y + Math.cos(angle) * r, z + Math.sin(angle) * r]), .0005, mark, { sides: 5, capped: true });
  } else {
    // Two of them side by side in one frame: the one nearer to the column is for the lamps.
    mesh.box([x + .0026, y - .0090, z - .0068], [.1260, y + .0090, z + .0182], vinyl, false);
    mesh.flat([[x + .0023, y + .0072, z - .0054], [x + .0023, y + .0072, z + .0168], [x + .0023, y - .0072, z + .0168], [x + .0023, y - .0072, z - .0054]], rubber);
    mesh.box([x + .0002, y - .0066, z + .0064], [x + .0026, y + .0066, z + .0162], rubber, false);
  }
  return mesh;
}
// What of it moves.
function buildReplayCabinSwitchLever(name = 'lever') {
  const mesh = createReplayCabinMesh(), { metal, rubber, mark } = replayCabinStuff;
  if (name === 'lever') mesh.tube([[0, 0, 0], replayCabinSwitches.lever.tip], share => { const r = .0013 + .0011 * share; return [r, r]; }, metal, { sides: 7, capped: true });
  else if (name === 'dial') {
    mesh.tube([[0, 0, 0], [-.0014, 0, 0]], .0056, rubber, { sides: 16, capped: true });
    mesh.box([-.0058, -.0056, -.0013], [-.0010, .0056, .0013], rubber, false);
    mesh.box([-.0060, .0026, -.0003], [-.0057, .0054, .0003], mark, false);
  } else {
    mesh.box([0, -.0066, -.0048], [.0030, .0066, .0048], rubber, false);
    // A lamp and its rays, as such switches have it.
    mesh.box([-.0002, .0012, -.0004], [.0001, .0044, .0002], mark, false);
    for (const up of [.0016, .0027, .0038]) mesh.box([-.0002, up, -.0022], [.0001, up + .0004, -.0009], mark, false);
  }
  return mesh;
}

// How headlamps that fold away come up or go down, `since` seconds after they were asked to: `raised` is how far up they are, on
// their way `from` there `to` 0 or 1. When it is the driver who does it, the hand reaches for the switch first, `press` of
// the way, and is back at the wheel when all is `over`. Asked again before that, everything goes on from where it was `then`: a hand
// that has not touched the switch yet goes back, and one that has sets it the other way.
const replayFolding = { reach: .40, flip: .12, stay: .10, back: .45, takes: .80 };
function replayFoldingAt(since, from, to, driven, then = {}) {
  const { reach, flip, stay, back, takes } = replayFolding, ease = value => { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
  if (!driven) return { raised: from + (to - from) * ease(since / takes), press: 0, flip: to, rising: to, over: since >= takes };
  const { press: near = 0, flip: set = 1 - to, rising: under = to } = then;
  if (from === to && set === to) return { raised: to, press: near * (1 - ease(since / back)), flip: to, rising: under, over: since >= back };
  const flipped = ease((since - reach) / flip), left = reach + flip + stay, start = reach + flip * .6;
  return { raised: from + (to - from) * ease((since - start) / takes), press: (near + (1 - near) * ease(since / reach)) * (1 - ease((since - left) / back)),
    flip: set + (to - set) * flipped, rising: under + (to - under) * ease(since / reach), over: since >= Math.max(start + takes, left + back) };
}
// How long the driver waits before letting go of the wheel for the switch, in seconds of the drive: until the left hand is not at a
// lever, and rather where the wheel is turned little. `long` is how long the hand is away. Nobody waits for long.
function replayHandFree(course, time, long) {
  const plan = replayCourseDriverPlan(course);
  let best = 0, least = Infinity;
  for (let wait = 0; wait <= 1.2; wait += .1) {
    const moments = Array.from({ length: 9 }, (_, i) => replayDriverAt(plan, time + wait + long * i / 8)), turns = moments.map(({ turn }) => turn);
    const busy = moments.some(({ hands }) => hands.left.lever > .02), work = (Math.max(...turns) - Math.min(...turns)) / Math.PI;
    const cost = wait + work + (busy ? 9 : 0);
    if (cost < least - 1e-9) [best, least] = [wait, cost];
  }
  return best;
}
// The driver with a hand at the switch of the lamps: `at` names the switch.
function replaySwitching(driver, { press = 0, flip = 0, rising = 1 }, at = 'lever') {
  const hand = replayCabinSwitches[at].side < 0 ? 'left' : 'right';
  return { ...driver, flip, hands: press ? { ...driver.hands, [hand]: { ...driver.hands[hand], press, flip, rising, at } } : driver.hands };
}
const replayCabinMoved = (part, [x, y, z], w = 1) => [0, 1, 2].map(k => part[k] * x + part[4 + k] * y + part[8 + k] * z + part[12 + k] * w);
// The handbrake turns about its foot, toward the driver as it is pulled.
function replayCabinBrakePart(pull) {
  const [x, y] = replayCabinLevers.brake[0], c = Math.cos(pull * .2), s = Math.sin(pull * .2);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x - c * x + s * y, y - s * x - c * y, 0, 1];
}
// The shift lever turns about its foot: toward the driver for second, and away for third.
function replayCabinShiftPart(gear) {
  const [x, y] = replayCabinLevers.shift[0], c = Math.cos(gear * .17), s = -Math.sin(gear * .17);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x - c * x + s * y, y - s * x - c * y, 0, 1];
}
// The end of an arm: its side, where the wrist is, and the way the sleeve goes from it.
const replayCabinWrist = (which, part) => [which, replayCabinMoved(part, replayCabinGrip.wrist), replayCabinMoved(part, replayCabinGrip.way, 0)];

// Where an arm bends. The left elbow stays below the hand, and a little to the left as that goes across
// or down to the lap, where it would meet the body. The right one hangs down and out,
// and is lifted to the side for the hand to go over the top.
// How far a hand has gone over to the other side of the wheel, from 0 to 1.
function replayCabinAcross(side, wrist) {
  const across = Math.max(0, Math.min(1, side < 0 ? (wrist[2] - .086 + .034) / .05 : (.064 - wrist[2] + .086) / .052));
  return across * across * (3 - 2 * across);
}
// How the driver's body sits in the belts. The shoulder of a hand that goes over the wheel comes forward with it, and so does
// the left one a little for the levers: `twist` turns the shoulders about the spine, to the front on the right. `lean` is how far
// the neck goes along with the head, forward and to the right.
const replayCabinTwist = { over: .20, lever: .09 };
function replayCabinBody(wrists, head = {}) {
  let twist = 0;
  for (const [side, wrist] of wrists) {
    twist += side * replayCabinTwist.over * replayCabinAcross(side, wrist);
    const away = side < 0 ? Math.max(0, Math.min(1, (.022 - wrist[2]) / .036)) : 0;
    twist -= replayCabinTwist.lever * away * away * (3 - 2 * away);
  }
  return { twist, lean: replayCabinNeck(head) };
}
// Where a place on the body goes. The hips stay in the seat, and the belts at the bar behind it.
function replayCabinBodyAt({ twist, lean }, [x, y, z]) {
  const part = value => Math.max(0, Math.min(1, value)), ease = value => part(value) ** 2 * (3 - 2 * part(value)), held = part((x + .285) / .17);
  const turn = twist * ease((y - .11) / .08) * held, up = Math.max(0, Math.min(1.1, (y - .085) / .135)) * held, a = x + .077, b = z - .086;
  return [-.077 + a * Math.cos(turn) + b * Math.sin(turn) + lean[0] * up, y, .086 + b * Math.cos(turn) - a * Math.sin(turn) + lean[1] * up];
}

function replayCabinArm(side, wrist, body = replayCabinBody([[side, wrist]])) {
  const { add, dot, unit } = replayVector, shoulder = replayCabinBodyAt(body, [-.064, .198, .086 + side * .044]), upper = .070, lower = .060;
  const reach = add(wrist, shoulder, -1), far = Math.min(upper + lower - .0015, Math.hypot(...reach)), along = unit(reach);
  const share = (upper * upper - lower * lower + far * far) / (2 * far), bend = Math.sqrt(Math.max(0, upper * upper - share * share));
  const lift = replayCabinAcross(side, wrist);
  const hang = side < 0 ? [-.15, -1, -.22 - .5 * lift - .45 * Math.max(0, Math.min(1, (.162 - wrist[1]) / .02))] : [-.15, -1 + .84 * lift, .75 + .35 * lift], out = unit(add(hang, along, -dot(hang, along)));
  return { shoulder, along, out, elbow: add(add(shoulder, along, share), out, bend) };
}

// The pedals hang from under the dash: where each turns, how far its pad is below that and toward the driver, half its width and
// height, and how far it swings when it is pressed to the floor, in radians.
const replayCabinPedals = {
  clutch: { at: [.166, .134, .060], pad: [-.017, -.058], half: [.0082, .0076], swing: .34 },
  brake: { at: [.166, .134, .085], pad: [-.017, -.058], half: [.0082, .0076], swing: .20 },
  gas: { at: [.166, .134, .109], pad: [-.013, -.062], half: [.0056, .0125], swing: .24 },
};
function buildReplayCabinPedal(name) {
  const mesh = createReplayCabinMesh(), { metal } = replayCabinStuff, { pad: [x, y], half: [across, high] } = replayCabinPedals[name];
  // The pad leans the way the sole comes to it.
  const lean = [.62 * high, .78 * high], on = (side, up, off = 0) => [x + lean[0] * up + off * .78, y + lean[1] * up - off * .62, side * across];
  putReplayCabinPlate(mesh, name === 'gas' ? 'gas' : 'pedal', [on(-1, 1), on(1, 1), on(1, -1), on(-1, -1)]);
  mesh.flat([on(-1, -1), on(1, -1), on(1, -1, .003), on(-1, -1, .003)], metal, [-1, -.2, 0]);
  for (const side of [-1, 1]) mesh.flat([on(side, 1), on(side, -1), on(side, -1, .003), on(side, 1, .003)], metal, [x, y, side * 9]);
  mesh.tube([[0, 0, 0], [x * .35, y * .5, 0], [x + .0026, y, 0]], () => [.0022, .0034], metal, { sides: 4, steps: 3 });
  return mesh;
}
function replayCabinPedalPart(name, press) {
  const { at, swing } = replayCabinPedals[name], c = Math.cos(press * swing), s = Math.sin(press * swing);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, ...at, 1];
}
// The middle of the pad of a pedal, at the side of the foot.
function replayCabinPadAt(name, press) {
  return replayCabinMoved(replayCabinPedalPart(name, press), [...replayCabinPedals[name].pad, 0]);
}

// A shoe, from its heel at the floor along its sole: forward, up, and to the right.
const replayCabinShoe = { long: .060, ankle: [.0015, .0235, 0] };
function buildReplayCabinShoe() {
  const mesh = createReplayCabinMesh(), { glove, rubber } = replayCabinStuff, { ankle } = replayCabinShoe;
  const mix = (list, share) => { const at = Math.min(list.length - 1.0001, share * (list.length - 1)), i = Math.floor(at); return list[i] + (list[i + 1] - list[i]) * (at - i); };
  mesh.tube([[-.0045, .0095, 0], [.008, .0118, 0], [.022, .0112, 0], [.040, .0080, 0], [.0575, .0055, 0]], share => [mix([.0070, .0096, .0092, .0062, .0030], share), mix([.0062, .0082, .0088, .0100, .0052], share)], glove, { sides: 8, steps: 6, capped: true });
  mesh.tube([[-.006, .0016, 0], [.010, .0016, 0], [.024, .0016, 0], [.044, .0016, 0], [.060, .0022, 0]], share => [.0019, mix([.0060, .0082, .0084, .0106, .0050], share)], rubber, { sides: 6, steps: 5, capped: true });
  mesh.tube([[.004, .012, 0], ankle, [-.001, .036, 0]], share => [.0092 - share * .0012, .0084 - share * .0006], glove, { sides: 8, steps: 2, flat: [1, 0, 0] });
  return mesh;
}
// How a shoe lies in the cabin: its heel, and what its sole points to.
function replayCabinShoePart(heel, toward) {
  const { add, cross, unit } = replayVector, along = unit(add(toward, heel, -1)), side = unit(cross(along, [0, 1, 0])), up = cross(side, along);
  return [...along, 0, ...up, 0, ...side, 0, ...heel, 1];
}
// Where both feet are. The right heel stands on the floor between the brake and the throttle, so that the toes point out on the
// throttle and straight ahead on the brake: from one to the other the foot turns about its heel, a little back from the pads. The left foot stands on its rest, waits over the clutch, or goes down
// with it: then the heel comes along, and the knee with it.
function replayCabinFeet({ clutch = 0, brake = 0, gas = 0, over = 0, ready = 0 } = {}) {
  const { add } = replayVector, mix = (a, b, share) => a.map((value, i) => value + (b[i] - value) * share);
  const waits = add(replayCabinPadAt('clutch', 0), [-.0045, .0035, 0]), pressed = add(replayCabinPadAt('clutch', clutch), [-.0016, .0010, 0]), touch = Math.min(1, clutch * 5);
  const pad = replayCabinPadAt('clutch', clutch), rest = replayCabinPadAt('clutch', 0), lift = 4 * ready * (1 - ready);
  const left = [
    add(mix([.1085, .0405, .040], add([.1085, .0440, .058], add(pad, rest, -1), .85), ready), [-.004, .006, 0], lift),
    add(mix([.1530, .0725, .0385], mix(waits, pressed, touch), ready), [-.005, .007, 0], lift)];
  const back = 4 * over * (1 - over);
  const right = [
    add(mix([.1065, .0400, .0945], [.1050, .0440, .0880], over), [-.002, .003, 0], back),
    add(mix(add(replayCabinPadAt('gas', gas), [-.0016, .0010, 0]), add(replayCabinPadAt('brake', brake), [-.0016, .0010, 0]), over), [-.007, .004, 0], back)];
  return { left: replayCabinShoePart(...left), right: replayCabinShoePart(...right) };
}
// The thighs and the shins, from the seat to the shoes. Both keep their length: the knee is where they meet, up and a little out.
const replayCabinLeg = { hip: [-.062, .09, .020], knee: [.026, .131, .041], thigh: .0993, shin: .1010 };
function replayCabinKnee(side, ankle) {
  const { add, dot, unit } = replayVector, { hip: [x, y, z], knee: [a, b, c], thigh, shin } = replayCabinLeg, hip = [x, y, .086 + side * z], way = add(ankle, hip, -1);
  const far = Math.min(thigh + shin - 1e-4, Math.hypot(...way)), along = unit(way), out = add([a, b, .086 + side * c], hip, -1);
  const share = (thigh ** 2 - shin ** 2 + far ** 2) / (2 * far), high = Math.sqrt(Math.max(0, thigh ** 2 - share ** 2));
  return { hip, knee: add(add(hip, along, share), unit(add(out, along, -dot(out, along))), high) };
}
function buildReplayCabinLegs(feet) {
  const mesh = createReplayCabinMesh(), { add } = replayVector, mix = (a, b, share) => a.map((value, i) => value + (b[i] - value) * share);
  for (const [side, part] of [[-1, feet.left], [1, feet.right]]) {
    const ankle = replayCabinMoved(part, replayCabinShoe.ankle), { hip, knee } = replayCabinKnee(side, ankle);
    mesh.tube([hip, add(mix(hip, knee, .57), [0, .0026, 0]), knee, add(mix(knee, ankle, .45), [-.0015, -.001, 0]), ankle],
      share => { const r = .0205 - .0085 * share; return [r, r]; }, replayCabinStuff.jacket, { sides: 9, steps: 9, from: side < 0 ? 4 : 6 });
  }
  return mesh;
}

// The body with the neck, and the belts over the shoulders, down to the bar of the cage behind. It is built upright, and bent for
// each picture.
function buildReplayCabinTorso() {
  const mesh = createReplayCabinMesh(), { suit, belt } = replayCabinStuff, mix = (a, b, t) => a + (b - a) * t;
  mesh.tube([[-.07, .085, .086], [-.076, .128, .086], [-.078, .168, .086], [-.078, .198, .086], [-.077, .216, .086]],
    share => [[.03, .042], [.026, .038], [.029, .045], [.025, .05], [.012, .021]].reduce((sum, pair, i) => pair.map((value, k) => sum[k] + value * Math.max(0, 1 - Math.abs(share * 4 - i))), [0, 0]), suit, { sides: 12, steps: 9, flat: [1, 0, 0] });
  for (const side of [-1, 1]) {
    mesh.sheet((u, v) => {
      const line = [[-.049, .134], [-.047, .171], [-.055, .204], [-.076, .219], [-.106, .217], [-.285, .2]], s = Math.min(4.999, v * 5), i = Math.floor(s), t = s - i, e = t * t * (3 - 2 * t);
      return [mix(line[i][0], line[i + 1][0], t), mix(line[i][1], line[i + 1][1], i === 4 ? t : (t + e) / 2), .086 + side * mix(.018, .024, v) + (u - .5) * .0135];
    }, 1, 12, belt, [-.15, 1, .086], [1, 14]);
  }
  mesh.tube([[-.076, .208, .086], [-.082, .232, .086]], .0155, suit, { sides: 9 });
  return mesh;
}

// The two arms, from the shoulders to where the hands are.
function buildReplayCabinArms(wrists, body = replayCabinBody(wrists)) {
  const mesh = createReplayCabinMesh(), { add, cross, unit } = replayVector;
  for (const [side, wrist, way] of wrists) {
    const { shoulder, along, out, elbow } = replayCabinArm(side, wrist, body);
    // The sleeve ends the way the arm goes and only half the way the hand is bent, so that it never folds over the glove.
    const ends = unit(add(unit(add(wrist, elbow, -1)), unit(way), .5));
    const top = add(shoulder, [-.004, .006, -side * .012]);
    mesh.tube([top, add(shoulder, [.006, .001, side * .004]), add(shoulder.map((v, i) => (v + elbow[i]) / 2), out, .0015), elbow, add(elbow.map((v, i) => (v + wrist[i]) / 2), out, .001), add(wrist, ends, -.006), add(wrist, ends, .003)],
      at => { const r = [.0118, .0148, .0128, .0112, .0108, .0098, .0098].reduce((sum, value, i) => sum + value * Math.max(0, 1 - Math.abs(at * 6 - i)), 0); return [r, r]; }, replayCabinStuff.jacket, { sides: 10, steps: 18, flat: unit(cross(along, out)), from: side < 0 ? 0 : 2 });
  }
  return mesh;
}

// The helmet, which turns and sways with the head.
function buildReplayCabinHead() {
  const mesh = createReplayCabinMesh(), { helmet, rubber, visor } = replayCabinStuff, mix = (a, b, t) => a + (b - a) * t;
  mesh.ball(replayCabinHelmet.at, replayCabinHelmet.size, helmet, 20, 12);
  mesh.tube([[-.0855, .2405, .086], [-.0845, .2295, .086]], share => [.0298 - .004 * share, .026 - .003 * share], rubber, { sides: 12, flat: [1, 0, 0] });
  mesh.sheet((u, v) => { const a = mix(-.86, .86, u), b = mix(-.32, .3, v); return [-.084 + Math.cos(a) * Math.cos(b) * .0345, .259 + Math.sin(b) * .0335, .086 + Math.sin(a) * Math.cos(b) * .03]; }, 10, 4, visor, [.4, .26, .086]);
  return mesh;
}
// The head turns about the neck, the neck bends, and the shoulders take the neck along the way it bends.
const replayCabinChest = .024, replayCabinUp = ({ sway = 0, nod = 0 }) => replayVector.unit([Math.tan(nod), 1, Math.tan(sway)]);
const replayCabinNeck = head => { const [x, , z] = replayCabinUp(head); return [x * replayCabinChest, z * replayCabinChest]; };
function replayCabinHeadPart({ turn = 0, sway = 0, nod = 0 } = {}) {
  const { cross, dot, unit, add } = replayVector, neck = [-.083, .22, .086], chest = replayCabinChest;
  const up = replayCabinUp({ sway, nod }), ahead = unit(add([1, 0, 0], up, -up[0])), right = cross(ahead, up);
  const x = add(ahead.map(value => value * Math.cos(turn)), right, Math.sin(turn)), z = add(right.map(value => value * Math.cos(turn)), ahead, -Math.sin(turn));
  const moved = [0, 1, 2].map(k => neck[k] + (k === 1 ? up[k] - 1 : up[k]) * chest - x[k] * neck[0] - up[k] * neck[1] - z[k] * neck[2]);
  return [...x, 0, ...up, 0, ...z, 0, ...moved, 1];
}

const replayCabinVertexShader = `
  attribute vec3 position;
  attribute vec3 normal;
  attribute vec2 uv;
  attribute vec2 stuff;
  uniform vec4 projection;
  uniform vec3 origin;
  uniform mat3 axes;
  uniform mat4 part;
  varying vec3 at;
  varying vec3 facing;
  varying vec2 place;
  varying float kind;
  varying float shade;
  void main() {
    at = (part * vec4(position, 1.)).xyz;
    facing = mat3(part[0].xyz, part[1].xyz, part[2].xyz) * normal;
    place = uv;
    kind = stuff.x;
    shade = stuff.y;
    vec3 camera = origin + axes * at;
    gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
  }
`;

function replayCabinWrapPlace(name) {
  const { wide, tall, [name]: { at: [x, y, width, height] } } = replayCabinWraps;
  return `vec4(${[x / wide, y / tall, width / wide, height / tall].map(value => value.toFixed(5))})`;
}

const replayCabinFragmentShader = `
  precision highp float;
  uniform vec3 eye;
  uniform mat4 part;
  uniform vec3 paint;
  uniform vec3 light;
  uniform vec3 airSky;
  uniform vec3 airHorizon;
  uniform vec3 airGround;
  // The lamps that shine in now: the way to each, and its color.
  uniform vec3 ways[4];
  uniform vec3 colors[4];
  uniform sampler2D picture;
  uniform sampler2D behind;
  uniform vec3 needles;
  uniform sampler2D prints;
  uniform sampler2D fittings;
  varying vec3 at;
  varying vec3 facing;
  varying vec2 place;
  varying float kind;
  varying float shade;
  float hash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float noise(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(cell), hash(cell + vec2(1., 0.)), f.x), mix(hash(cell + vec2(0., 1.)), hash(cell + vec2(1., 1.)), f.x), f.y);
  }
  float edge(float value, float soft) { return smoothstep(-soft, soft, value); }
  // How much of what comes along a way gets in through the windows.
  float entering(vec3 p, vec3 way, float soft) {
    float roof = way.y > .0001 ? (${replayCabinOpenings.roof} - p.y) / way.y : 1000.;
    float side = abs(way.z) > .0001 ? (sign(way.z) * .205 - p.z) / way.z : 1000.;
    float lean = way.x * ${replayCabinOpenings.plane[0]} + way.y * ${replayCabinOpenings.plane[1]}, front = lean > .0001 ? (${replayCabinOpenings.plane[2]} - p.x * ${replayCabinOpenings.plane[0]} - p.y * ${replayCabinOpenings.plane[1]}) / lean : 1000.;
    float back = way.x < -.0001 ? (-.36 - p.x) / way.x : 1000.;
    float far = min(min(roof, side), min(front, back));
    if (far < 0.) return 1.;
    vec3 q = p + way * far;
    soft += far * soft * 3.;
    if (far == roof) return 0.;
    if (far == front) return edge(q.y - ${replayCabinOpenings.screen[0]}, soft) * edge(${replayCabinOpenings.screen[1]} - q.y, soft) * edge(.186 - abs(q.z), soft);
    if (far == side) return edge(q.y - ${replayCabinOpenings.side[0]}, soft) * edge(${replayCabinOpenings.side[1]} - q.y, soft) * edge(q.x + .25, soft) * edge(.225 - (q.y - ${replayCabinOpenings.side[0]}) * ${replayCabinOpenings.slant} - q.x, soft);
    return .5 * edge(q.y - ${replayCabinOpenings.rear[0]}, soft) * edge(${replayCabinOpenings.rear[1]} - q.y, soft) * edge(.15 - abs(q.z), soft);
  }
  // How long the bar of the handbrake is, in its own widths, and how many holes it has.
  const float BAR_LONG = ${(replayCabinBarLong()).toFixed(3)}, BAR_HOLES = ${replayCabinBar.holes.toFixed(1)};
  // Down to where the display and the gauges reach on the picture of the dials, and the shape of the mirror.
  const float SCREEN = ${(replayCabinPanel.screen / replayCabinPanel.tall).toFixed(5)}, GAUGES = ${((replayCabinPanel.screen + replayCabinPanel.gauges) / replayCabinPanel.tall).toFixed(5)}, MIRROR = ${(replayCabinMirror.wide / replayCabinMirror.tall).toFixed(3)};
  const vec4 WRAP_LEFT = ${replayCabinWrapPlace('left')}, WRAP_RIGHT = ${replayCabinWrapPlace('right')}, WRAP_LEFT_LEG = ${replayCabinWrapPlace('leftLeg')}, WRAP_RIGHT_LEG = ${replayCabinWrapPlace('rightLeg')}, WRAP_BODY = ${replayCabinWrapPlace('body')}, WRAP_HELMET = ${replayCabinWrapPlace('helmet')}, WRAP_LEFT_GLOVE = ${replayCabinWrapPlace('leftGlove')}, WRAP_RIGHT_GLOVE = ${replayCabinWrapPlace('rightGlove')};
  const float LONG_ARM = ${replayCabinWraps.left.long.toFixed(4)}, LONG_LEG = ${replayCabinWraps.leftLeg.long.toFixed(4)}, LONG_BODY = ${replayCabinWraps.body.long.toFixed(4)}, LONG_GLOVE = ${replayCabinWraps.leftGlove.long.toFixed(4)};
  const float HELMET_HIGH = ${replayCabinWraps.helmet.high.toFixed(4)}, HELMET_TALL = ${(replayCabinWraps.helmet.at[3] / replayCabinWraps.helmet.at[2] * 2 * Math.PI).toFixed(5)};
  ${replayStuffNames(replayCabinStuff)}
  bool is(float stuff) { return abs(kind - stuff) < .5; }
  // Where on the picture of the prints a place on a wrap is. The last value tells whether the wrap reaches there. A little over
  // its edge still counts, and is printed too, or a dotted line would show where a wrap closes.
  vec3 wrapped(vec2 on, vec4 where) { return vec3(where.xy + on * where.zw, step(max(max(-on.x, -on.y), max(on.x, on.y) - 1.), .01)); }
  void main() {
    if (is(STUFF_SCREEN)) { gl_FragColor = vec4(texture2D(picture, vec2(place.x, place.y * SCREEN)).rgb, 1.); return; }
    if (is(STUFF_CLUSTER)) {
      // The display under the cowl is cut to half a round.
      vec2 on = vec2(abs(place.x * 2. - 1.), max(.7 - place.y, 0.) / .7);
      if (pow(on.x, 2.6) + pow(on.y, 2.6) > 1.) discard;
      gl_FragColor = vec4(texture2D(picture, vec2(place.x, mix(GAUGES, 1., place.y))).rgb, 1.);
      return;
    }
    if (is(STUFF_GAUGE)) {
      // The face of a gauge, and its needle.
      float which = floor(place.x);
      vec2 on = vec2(fract(place.x), place.y) - .5;
      if (length(on) > .5) discard;
      vec3 face = texture2D(picture, vec2((which + on.x + .5) / 3., SCREEN + (GAUGES - SCREEN) * (on.y + .5))).rgb;
      float value = which < .5 ? needles.x : which < 1.5 ? needles.y : needles.z, turn = (value * 1.5 - .75) * 3.14159;
      vec2 way = vec2(sin(turn), -cos(turn));
      float along = dot(on, way), off = abs(on.x * way.y - on.y * way.x);
      float needle = (1. - smoothstep(.014, .03, off + max(along, 0.) * .02)) * step(-.09, along) * step(along, .40);
      face = mix(face, vec3(1., .30, .10), needle);
      face = mix(face, vec3(.05), 1. - smoothstep(.05, .065, length(on)));
      gl_FragColor = vec4(face * (.55 + .35 * light), 1.);
      return;
    }
    if (is(STUFF_MIRROR)) {
      // What is behind, turned round as a mirror does, a little dimmer, and with a dark rim.
      vec2 rim = min(place, 1. - place) * vec2(MIRROR, 1.);
      vec3 seen = texture2D(behind, vec2(1. - place.x, place.y)).rgb * vec3(.88, .92, .92);
      gl_FragColor = vec4(seen * smoothstep(.0, .09, min(rim.x, rim.y)), 1.);
      return;
    }
    if (is(STUFF_WING)) {
      // The mirrors on the doors show the two ends of the same wide picture, and the flank of the car along their inner side.
      vec2 on = abs(place * 2. - 1.);
      on *= on;
      float round_ = dot(on, on), inner = at.z < 0. ? 1. - place.x : place.x;
      if (round_ > 1.05) discard;
      vec3 seen = texture2D(behind, vec2(1. - (at.z < 0. ? place.x * .36 : .64 + place.x * .36), place.y)).rgb * vec3(.88, .92, .92);
      float flank = .17 - .05 * place.y, low = smoothstep(.25, .9, place.y);
      vec3 side = pow(paint * light * (.30 - .20 * low) + .02 * (1. - low), vec3(1. / 2.2));
      seen = mix(seen, side, (1. - smoothstep(flank - .015, flank + .015, inner)) * smoothstep(.24, .30, place.y));
      gl_FragColor = vec4(seen * (1. - smoothstep(.70, .84, round_)) + .012, 1.);
      return;
    }
    vec3 view = normalize(eye - at), n = normalize(facing);
    if (dot(n, view) < 0.) n = -n;
    if (is(STUFF_BAR) && place.x > 0.) {
      // The broad sides of the handbrake: the holes through them, and the round end.
      vec2 on = vec2(place.x - .5, (1. - place.y) * BAR_LONG);
      if (on.y < .5 && length(vec2(on.x, .5 - on.y)) > .5) discard;
      float hole = (on.y - .62) / BAR_LONG * BAR_HOLES * 1.06;
      if (length(vec2(on.x, (fract(hole) - .5) * BAR_LONG / BAR_HOLES / 1.06)) < .27 && hole > 0. && hole < BAR_HOLES) discard;
    }
    if (is(STUFF_GLASS)) {
      bool screen = n.x < -.3 && at.x > 0., beside = abs(n.z) > .5;
      vec2 size = screen ? vec2(.375, .237) : beside ? vec2(.44, .095) : vec2(.33, .081);
      vec2 rim = min(place, 1. - place) * size;
      float edges = min(rim.x, rim.y), cover = 0.;
      vec3 glow = vec3(0.);
      if (beside) {
        // The opening for the hand slides in a frame of its own: no pane is there.
        vec2 hole = abs(at.xy - vec2(-.075, .259)) - vec2(.046, .022);
        float out_ = length(max(hole + .010, 0.)) + min(max(hole.x, hole.y) + .010, 0.) - .010;
        if (out_ < 0.) discard;
        cover = .92 * (1. - smoothstep(.0028, .0036, out_));
        // Small screws hold the plastic to its frame.
        vec2 bolt = rim.y < rim.x ? vec2(fract(place.x * 9.) - .5, 0.) * size.x / 9. : vec2(fract(place.y * 4.) - .5, 0.) * size.y / 4.;
        bolt.y = edges - .009;
        cover = max(cover, .9 * (1. - smoothstep(.0016, .0022, length(bolt))));
        cover = max(cover, .95 * (1. - smoothstep(.0040, .0046, edges)));
      } else {
        // Black enamel around the edge ends in rows of dots.
        vec2 cell = fract(place * size / .0023) - .5;
        float dots = 1. - smoothstep(-.06, .06, length(cell) - .52 * (1. - smoothstep(.008, .0155, edges)));
        cover = max(1. - smoothstep(.0075, .0083, edges), dots * step(edges, .0155) * (screen ? step(.12, place.y) : 1.)) * .97;
      }
      // The other windows, mirrored faintly, and more so where the look goes along the pane.
      float skim = .035 + .8 * pow(1. - max(dot(n, view), 0.), 5.);
      vec3 back = reflect(-view, n);
      glow += (airHorizon * .5 + .12) * light * entering(at + n * .003, back, .012) * skim * 1.3;
      // Fine scratches and dust light up around a lamp that is looked toward.
      float dust = noise(place * size * vec2(420., 1500.));
      for (int i = 0; i < 4; i++) {
        float toward = max(dot(-view, ways[i]), 0.);
        glow += colors[i] * (pow(toward, 7.) * .035 + pow(toward, 60.) * .10) * (.25 + 1.3 * dust * dust);
        glow += colors[i] * pow(max(dot(back, ways[i]), 0.), 500.) * .5;
      }
      glow = pow(min(glow, vec3(1.)), vec3(.62)) * .55;
      // The pane itself takes a little of the light, tinged green.
      vec3 tinge = vec3(.012, .020, .018);
      gl_FragColor = vec4(mix(glow + tinge, vec3(.018), cover), max(cover, .055));
      return;
    }
    // What each stuff is: its color, how rough and how metallic it is, and how much of a nap catches the light.
    vec3 base = vec3(.02);
    float rough = .5, metal = 0., nap = 0., clear = .04;
    // Around the arms 0 is their left, and a quarter their top. Around a leg it goes from its top to its right, and around the body from the front to its left.
    float which = is(STUFF_JACKET) || is(STUFF_GLOVE) ? floor(place.x * .5 + .25) : 0., round_ = place.x - which * 2., turn = 0., high = 0., stripe = 0.;
    vec3 spot = vec3(0.);
    if (is(STUFF_JACKET)) spot = which < 1.5 ? wrapped(vec2(place.y / LONG_ARM, round_), which < .5 ? WRAP_LEFT : WRAP_RIGHT) : wrapped(vec2(place.y / LONG_LEG, round_), which < 2.5 ? WRAP_LEFT_LEG : WRAP_RIGHT_LEG);
    else if (is(STUFF_SUIT)) spot = wrapped(vec2(place.y / LONG_BODY, round_), WRAP_BODY);
    else if (is(STUFF_GLOVE) && which > .5) spot = wrapped(vec2(place.y / LONG_GLOVE, round_), dot(cross(part[0].xyz, part[1].xyz), part[2].xyz) < 0. ? WRAP_LEFT_GLOVE : WRAP_RIGHT_GLOVE);
    else if (is(STUFF_HELMET) && at.y > .1) {
      // Where that is on the helmet, however the head is held. The map of it closes at the front, where the visor is.
      vec3 own = (vec4(at - part[3].xyz, 0.) * part).xyz, on = normalize((own - vec3(${replayCabinHelmet.at})) / vec3(${replayCabinHelmet.size}));
      turn = .5 - atan(-on.z, -on.x) / 6.28319; high = asin(clamp(on.y, -1., 1.)); stripe = abs(own.z - .086);
      spot = wrapped(vec2(turn, (HELMET_HIGH - high) / HELMET_TALL), WRAP_HELMET);
    }
    vec4 print = is(STUFF_FITTING) ? texture2D(fittings, place) : texture2D(prints, spot.xy) * spot.z;
    vec2 flatPlace = abs(n.y) > .6 ? at.xz : abs(n.x) > .6 ? at.zy : at.xy;
    if (is(STUFF_SHELL)) {
      // Painted sheet metal, scuffed and dusty low down.
      float worn = noise(flatPlace * 90.) * .6 + noise(flatPlace * 310.) * .4;
      base = paint * (.80 + .25 * worn);
      base = mix(base, vec3(.10, .095, .09), (1. - smoothstep(.03, .11, at.y)) * (.35 + .4 * worn));
      rough = .30 + .25 * worn; clear = .05;
      // Spot welds along the seams.
      vec2 weld = vec2(fract(at.x * 42.) - .5, 0.);
      if (abs(n.z) > .5) weld.y = (at.y - .2) * 42.; else weld.y = 9.;
      base *= 1. - .35 * (1. - smoothstep(.10, .16, length(weld)));
    } else if (is(STUFF_CAGE)) { base = vec3(.022, .023, .025); rough = .34 + .10 * noise(place * vec2(90., 1500.)); clear = .055; }
    else if (is(STUFF_FLOCK)) {
      // Flock: black, but every fiber that stands against the light shows.
      float fiber = hash(floor(at.xz * 5200.) + floor(at.y * 5200.));
      base = vec3(.013) * (.7 + .6 * fiber); rough = .95; nap = .06; clear = .0;
    } else if (is(STUFF_VINYL)) {
      // Vinyl with a fine grain, satin where a window lies in it.
      float grain = noise(flatPlace * 1500.);
      n = normalize(n + (vec3(grain, noise(flatPlace * 1500. + 7.), noise(flatPlace * 1500. + 19.)) - .5) * .10);
      base = vec3(.021, .022, .024) * (.82 + .36 * grain); rough = .46; clear = .05;
    } else if (is(STUFF_SUEDE)) { base = vec3(.020, .020, .022) * (.75 + .5 * noise(place * vec2(60., 900.))); rough = .9; nap = .09; clear = .0; }
    else if (is(STUFF_METAL)) { base = vec3(.36, .37, .39) * (.86 + .22 * noise(vec2(at.y * 260., (at.x + at.z) * 2600.))); rough = .30; metal = 1.; }
    else if (is(STUFF_BAR)) { base = vec3(.93, .94, .97) * (.92 + .12 * noise(vec2(place.x * 90., place.y * 9.))); rough = .30; metal = .45; }
    else if (is(STUFF_ANODIZED)) { base = vec3(.62, .018, .022); rough = .28; metal = .7; }
    else if (is(STUFF_CARBON) || is(STUFF_FITTING)) {
      vec2 cloth = is(STUFF_FITTING) ? flatPlace * 700. : place * 8., cell = floor(cloth);
      float over = mod(cell.x + cell.y, 2.), thread = over > .5 ? fract(cloth.x) : fract(cloth.y);
      base = vec3(.014 + .022 * over) * (.7 + .5 * sin(thread * 3.14159)); rough = is(STUFF_FITTING) ? .34 : .16; clear = .06;
    } else if (is(STUFF_SUIT) || is(STUFF_GLOVE) || is(STUFF_JACKET)) {
      // Cloth in folds. The gloves have a palm and seams of another color.
      bool cloth = !is(STUFF_GLOVE);
      vec2 fold = cloth ? vec2(place.x * 5., place.y * 105.) : vec2(place.x * 7., place.y * 260.);
      float a = noise(fold), dx = noise(fold + vec2(.35, 0.)) - a, dy = noise(fold + vec2(0., .35)) - a;
      vec3 t = normalize(cross(n, vec3(.3, 1., .2))), b = cross(n, t);
      n = normalize(n + (t * dx + b * dy) * (cloth ? 1.7 : .8) * (1. - .6 * print.a));
      float knit = .88 + .2 * hash(floor(place * vec2(240., 5200.)));
      if (cloth) {
        // A white suit. A broad navy stripe with a thin one beside it runs down the arms, the legs and the flanks, and
        // the cuffs, the shoulders and the collar are navy too.
        float middle = is(STUFF_SUIT) ? .27 : which < .5 ? .74 : which < 1.5 ? .42 : which < 2.5 ? .16 : .90;
        float off = fract(round_ - middle + .5) - .5, navy = step(abs(off), .055) + step(abs(off - .085), .010) * step(which, 1.5);
        if (is(STUFF_SUIT)) navy += step(.203, at.y);
        else if (which < 1.5) navy += step(.136, place.y) + step(place.y, .010);
        base = mix(vec3(.60, .60, .61), vec3(.010, .019, .072), min(navy, 1.));
      } else base = mix(vec3(.026, .027, .030), vec3(.055, .055, .058), step(abs(round_ - .27), .05) * step(.004, place.y));
      base *= knit; rough = .85; nap = .035; clear = .01;
    } else if (is(STUFF_RUBBER)) { base = vec3(.014); rough = .55; clear = .03; }
    else if (is(STUFF_HELMET)) {
      base = vec3(.34, .014, .012); rough = .12; clear = .06;
      if (at.y > .1) {
        // A white helmet with a stripe of the car's color over its top, black where it ends at the neck.
        base = mix(vec3(.78, .78, .76), paint, step(stripe, .0085));
        base = mix(base, vec3(.02), step(abs(stripe - .0098), .0008) + step(high, -.57));
      }
    }
    else if (is(STUFF_BELT)) { base = vec3(.26, .015, .02) * (.7 + .4 * step(.5, fract(place.y * 26.)) * step(.08, abs(place.x - .5))); rough = .7; clear = .02; }
    else if (is(STUFF_MARK)) { base = at.x > .05 && at.y > .27 ? vec3(.008, .009, .011) : vec3(.62, .40, .03); rough = .5; clear = at.y > .27 ? .02 : .04; }
    else if (is(STUFF_VISOR)) { base = vec3(.004); rough = .03; clear = .09; }

    // The picture holds its colors as thick as they lie, so that no dark rim comes in around a white letter.
    vec3 ink = print.rgb / max(print.a, .004);
    base = mix(base, ink * ink * .82, print.a);

    float straight = max(dot(n, view), 0.), low = shade * shade;
    vec3 outside = mix(airHorizon, airSky, .35) * 1.15 + .10;
    // The light that the windows let in on the whole, warmer from below, where the floor throws it back.
    vec3 around = light * light * mix(vec3(.80, .74, .68), vec3(1., 1.02, 1.06), n.y * .5 + .5) * (.03 + 1.30 * shade);
    vec3 diffuse = around, shine = vec3(0.);
    float power = 2. / max(.0004, rough * rough * rough * rough) - 1.;
    power = clamp(power, 2., 900.);
    vec3 tint = mix(vec3(clear), base, metal);
    for (int i = 0; i < 4; i++) {
      float front = dot(n, ways[i]);
      if (front <= 0. || colors[i].g <= .001) continue;
      vec3 lit = colors[i] * front * entering(at, ways[i], .005) * smoothstep(.02, .12, shade);
      diffuse += lit;
      shine += lit * tint * pow(max(dot(n, normalize(ways[i] + view)), 0.), power) * (power + 8.) / 25.;
    }
    // A smooth thing mirrors the windows.
    float graze = pow(1. - straight, 5.) * (1. - rough);
    vec3 ray = reflect(-view, n);
    float window = entering(at + n * .002, ray, .006 + rough * .09);
    vec3 seen = mix(vec3(.012), (ray.y > 0. ? outside : airGround * 1.4 + airHorizon * .25) * (.4 + .6 * light), window * smoothstep(.0, .10, shade));
    vec3 color = base * (1. - metal * .82) * diffuse + shine + seen * (tint * (1. - rough * .7) + graze * .7);
    // A nap glows where it is seen from the side.
    color += nap * pow(1. - straight, 2.2) * diffuse * .55;
    // The keys are lit from behind.
    if (is(STUFF_FITTING) && place.y > .56 && place.x < .172) color += ink * ink * .30;
    // The cabin is dim next to the day or the lamps outside.
    color *= .74;
    color = color * (1. + color * .12) / (1. + color * .55);
    gl_FragColor = vec4(pow(min(color, vec3(1.)), vec3(1. / 2.2)), 1.);
  }
`;

// The lamps that shine into a car at a place, as ways and colors in the car's own frame. They hang in rows over the
// course, so the light sweeps through the cabin as the car goes by under them and turns. Only the strongest four are
// kept, each less what the fifth has, so that none of them comes or goes with a jump.
function replayCabinLamps({ air, place, heading, light, sun = null }) {
  const cos = Math.cos(heading), sin = Math.sin(heading), own = ([x, y, z]) => [cos * x + sin * z, y, cos * z - sin * x], found = [];
  const { every, high, lamps } = air;
  if (Math.max(...lamps) > 0) {
    const near = place.map(value => Math.floor(value / every));
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const x = (near[0] + i + .5) * every - place[0], z = (near[1] + j + .5) * every - place[1], y = high - .25, far = Math.hypot(x, y, z);
      const way = own([x / far, y / far, z / far]);
      // The rows end where the grid does, so a lamp fades before that.
      const share = (y / far) ** 1.1 * Math.max(0, 1 - Math.hypot(x, z) / (every * 3)) * (.6 + .4 * Math.max(0, way[0])) * Math.min(1, Math.hypot(x, z) / y / .7);
      found.push({ way, share });
    }
    found.sort((a, b) => b.share - a.share);
  }
  const rest = found[4]?.share ?? 0;
  const result = found.slice(0, 4).map(({ way, share }) => ({ way, color: lamps.map((value, k) => value * (share - rest) * 3.6 * (.3 + .7 * light[k])) }));
  const day = sun ?? (air.sun > .6 ? { way: replayVector.unit(replaySun), color: [1.9, 1.75, 1.5].map(value => value * air.sun) } : null);
  if (day && Math.max(...day.color) > .001) {
    if (result.length === 4) result.pop();
    result.unshift({ way: own(day.way), color: day.color });
  }
  while (result.length < 4) result.push({ way: [0, 1, 0], color: [0, 0, 0] });
  return result;
}

// The small display before the driver: the speed, and the angle as a row of lights with its number.
function paintReplayCabinScreen(ctx, width, height, { kmh, slip }) {
  ctx.fillStyle = '#04070a';
  ctx.fillRect(0, 0, width, height);
  const cells = 20, lit = Math.min(cells, slip / 90 * cells);
  for (let i = 0; i < cells; i++) {
    ctx.fillStyle = i < lit ? i < 9 ? '#38d6a4' : i < 14 ? '#ffc25d' : '#ff4d3a' : '#18222a';
    ctx.fillRect(12 + i * (width - 24) / cells, 10, (width - 24) / cells - 3, 14);
  }
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#eef6fa';
  ctx.font = 'italic 800 68px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(`${Math.round(slip)}°`, 14, height - 20);
  ctx.textAlign = 'right';
  ctx.font = 'italic 700 46px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(kmh.toFixed(0), width - 14, height - 34);
  ctx.fillStyle = '#7f929e';
  ctx.font = '600 16px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('km/h', width - 14, height - 14);
}

// The faces of the three gauges, side by side. The needles are drawn over them by the shader.
function paintReplayCabinGauges(ctx, top, width, height) {
  const each = width / 3, r = Math.min(each, height) / 2;
  ctx.fillStyle = '#07090b';
  ctx.fillRect(0, top, width, height);
  ctx.textAlign = 'center';
  for (const [i, name] of ['BOOST', 'WATER', 'OIL'].entries()) {
    const x = each * (i + .5), y = top + height / 2;
    for (let k = 0; k <= 10; k++) {
      const turn = (k / 10 * 1.5 - .75) * Math.PI, long = k % 5 ? .10 : .18;
      ctx.strokeStyle = k > 8 ? '#ff4d3a' : '#dfe8ec';
      ctx.lineWidth = k % 5 ? 2 : 3.4;
      ctx.beginPath();
      ctx.moveTo(x + Math.sin(turn) * r * .9, y - Math.cos(turn) * r * .9);
      ctx.lineTo(x + Math.sin(turn) * r * (.9 - long), y - Math.cos(turn) * r * (.9 - long));
      ctx.stroke();
    }
    ctx.fillStyle = '#9fb0b9';
    ctx.font = '700 13px ui-sans-serif, system-ui, sans-serif';
    ctx.fillText(name, x, y + r * .66);
  }
}

// The display under the cowl: a pale liquid crystal with the revs as a row of bars along its round, the gear and the speed,
// and over it the lamps that tell when to change gear.
function paintReplayCabinCluster(ctx, top, width, height, { kmh, gear }, lit) {
  const x = width / 2, y = top + height * .97, ink = '#1b2118';
  ctx.fillStyle = '#07090b';
  ctx.fillRect(0, top, width, height);
  ctx.fillStyle = '#aab494';
  ctx.beginPath();
  ctx.ellipse(x, top + height * .80, width * .435, height * .62, 0, Math.PI, 0);
  ctx.lineTo(x + width * .435, top + height * .93);
  ctx.lineTo(x - width * .435, top + height * .93);
  ctx.fill();
  for (let i = 0; i < replayCabinBars; i++) {
    const turn = Math.PI * (1.03 + .94 * i / (replayCabinBars - 1)), c = Math.cos(turn), s = Math.sin(turn);
    ctx.strokeStyle = i < lit ? ink : 'rgba(27, 33, 24, .13)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x + c * width * .41, y - height * .17 + s * height * .56);
    ctx.lineTo(x + c * width * .335, y - height * .17 + s * height * .43);
    ctx.stroke();
  }
  for (let i = 0; i < 8; i++) {
    const turn = Math.PI * (1.29 + .42 * i / 7);
    ctx.fillStyle = lit < 14 + i ? '#2a3034' : i < 4 ? '#3fe08a' : i < 6 ? '#ffc25d' : '#ff4d3a';
    ctx.beginPath();
    ctx.arc(x + Math.cos(turn) * width * .455, top + height * .80 + Math.sin(turn) * height * .705, 4.6, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.font = '800 62px ui-sans-serif, system-ui, sans-serif';
  // From the camera the rim of the wheel lies over the lower left: the gear stands to the right of it.
  ctx.fillText(gear, x + 42, y - 16);
  ctx.textAlign = 'right';
  ctx.font = '700 32px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText(kmh.toFixed(0), x + 12, y - 32);
  ctx.font = '700 14px ui-sans-serif, system-ui, sans-serif';
  ctx.fillText('km/h', x + 12, y - 16);
}

// Puts the cabin on the graphics card of the car it belongs to. Null where it cannot be drawn.
function createReplayCabin(gl) {
  const shader = createReplayCarProgram(gl, replayCabinVertexShader, replayCabinFragmentShader);
  const { wide: panelWide, tall: panelTall, screen: screenHeight, gauges: gaugesHeight } = replayCabinPanel, panel = Object.assign(document.createElement('canvas'), { width: panelWide, height: panelTall }), pen = panel.getContext('2d');
  const mirror = Object.assign(document.createElement('canvas'), { width: replayCabinMirror.pixels[0], height: replayCabinMirror.pixels[1] }).getContext('2d');
  if (!shader || !pen) return null;
  const { add } = replayVector, { at: hub, up, out, side } = replayCabinWheel;
  const still = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const frame = (a, b, c, at) => [...a, 0, ...b, 0, ...c, 0, ...at, 1];
  const wheelPart = turn => frame(add(side.map(value => value * Math.cos(turn)), up, -Math.sin(turn)), add(up.map(value => value * Math.cos(turn)), side, Math.sin(turn)), out, hub);
  const put = (mesh, part = null, buffers = { corners: gl.createBuffer(), order: gl.createBuffer() }) => {
    const { values, order, stride } = mesh;
    for (let i = 0; i < values.length; i += stride) {
      const at = values.slice(i, i + 3), normal = values.slice(i + 3, i + 6);
      values[i + 9] = replayCabinShade(part ? replayCabinMoved(part, at) : at, part ? replayCabinMoved(part, normal, 0) : normal);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.order);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(order), gl.STATIC_DRAW);
    return { ...buffers, count: order.length };
  };
  const rest = { left: { angle: -75 * Math.PI / 180, off: 0 }, right: { angle: 75 * Math.PI / 180, off: 0 } };
  const parts = { cabin: put(buildReplayCabin()), wheel: put(buildReplayCabinWheel(), wheelPart(0)), hand: put(buildReplayCabinHand(), replayCabinHandPart(1, rest.right)), glass: put(buildReplayCabinGlass()), handbrake: put(buildReplayCabinBrake()), shift: put(buildReplayCabinShift()), head: put(buildReplayCabinHead()) };
  // A car whose lamps fold away has the switch for them, named by `at`, and the hand on its side can point at it. Made when it is first needed.
  let folding = null;
  const fold = at => {
    if (folding) return folding;
    const { side } = replayCabinSwitches[at], plate = put(buildReplayCabinSwitchPlate(at)), lever = put(buildReplayCabinSwitchLever(at), replayCabinSwitchPart(0, at));
    // Both shapes of the hand share the buffers that it is bent in.
    const [open, closed] = [true, false].map(buildReplayCabinHand), held = replayCabinHandPart(side, side < 0 ? rest.left : rest.right), hand = put(open, held);
    put(closed, held, { corners: hand.corners, order: hand.order });
    return folding = { plate, lever, closed: closed.values, open: open.values, hand, bent: new Float32Array(closed.values.length) };
  };
  // The legs move too little for the light on them to change: it is told once, for a driver who sits still.
  const standing = replayCabinFeet({ ready: 1 }), legs = buildReplayCabinLegs(standing);
  Object.assign(parts, { legs: put(legs), shoe: put(buildReplayCabinShoe(), standing.right), pedals: Object.fromEntries(Object.keys(replayCabinPedals).map(name => [name, put(buildReplayCabinPedal(name), replayCabinPedalPart(name, 0))])) });
  const legLight = legs.values.filter((_, i) => i % legs.stride === 9);
  const torso = buildReplayCabinTorso(), bent = new Float32Array(torso.values.length);
  parts.torso = put(torso);
  bent.set(torso.values);
  const arms = { corners: gl.createBuffer(), order: gl.createBuffer(), count: 0 };
  const picture = gl.createTexture(), behind = gl.createTexture();
  const send = image => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR);
  };
  const prints = gl.createTexture(), printPen = Object.assign(document.createElement('canvas'), { width: replayCabinWraps.wide, height: replayCabinWraps.tall }).getContext('2d');
  if (printPen) {
    paintReplayCabinWraps(printPen);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, prints);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    send(printPen.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    printPen.canvas.width = printPen.canvas.height = 0;
    gl.activeTexture(gl.TEXTURE0);
  }
  const fittings = gl.createTexture(), fittingPen = Object.assign(document.createElement('canvas'), { width: replayCabinFittings.wide, height: replayCabinFittings.tall }).getContext('2d');
  if (fittingPen) {
    paintReplayCabinFittings(fittingPen);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, fittings);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    send(fittingPen.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.activeTexture(gl.TEXTURE0);
  }
  const showMirror = () => {
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, behind);
    if (mirror) send(mirror.canvas);
    gl.activeTexture(gl.TEXTURE0);
  };
  let shown;
  const showDial = dial => {
    const lit = Math.round(replayCabinRevs(dial) / replayCabinMostRevs * replayCabinBars), said = `${dial.kmh.toFixed(0)} ${Math.round(dial.slip)} ${dial.gear} ${lit}`;
    // The car keeps its own pictures in the first two places.
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, picture);
    if (said === shown) return gl.activeTexture(gl.TEXTURE0);
    shown = said;
    paintReplayCabinScreen(pen, panel.width, screenHeight, dial);
    paintReplayCabinGauges(pen, screenHeight, panel.width, gaugesHeight);
    paintReplayCabinCluster(pen, screenHeight + gaugesHeight, panel.width, panel.height - screenHeight - gaugesHeight, dial, lit);
    send(panel);
    gl.activeTexture(gl.TEXTURE0);
  };
  const draw = ({ corners, order, count }, part) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
    for (const [name, size, offset] of [['position', 3, 0], ['normal', 3, 12], ['uv', 2, 24], ['stuff', 2, 32]]) {
      const location = shader.attributeAt(name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 40, offset);
    }
    gl.uniformMatrix4fv(shader.at('part'), false, part);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  };
  return {
    // The pen for the picture that the mirror shows.
    mirror,
    triangles: (parts.cabin.count + parts.wheel.count + parts.handbrake.count + parts.shift.count + parts.head.count + parts.legs.count + parts.torso.count + parts.pedals.clutch.count * 3 + (parts.hand.count + parts.shoe.count) * 2) / 3,
    // `folds` names the switch for the headlamps. `driver` is all that the driver does at the moment, as replayCourseDriverAt tells it. None of it may be missing.
    // Seen with the driver's `own` eyes, the helmet they are in is left out.
    draw({ projection, origin, axes, eye, driver: { turn, hands, feet, head, flip = 0 }, dial, paint, light, air, place, heading, sun, own = false, folds = null }) {
      const left = replayCabinHandPart(-1, hands.left), right = replayCabinHandPart(1, hands.right), shoes = replayCabinFeet(feet);
      const cloth = buildReplayCabinLegs(shoes).values;
      for (let i = 0; i < legLight.length; i++) cloth[i * 10 + 9] = legLight[i];
      gl.bindBuffer(gl.ARRAY_BUFFER, parts.legs.corners);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cloth), gl.DYNAMIC_DRAW);
      // How much light an arm gets is told from where it is held most, which is near enough for it.
      const wrists = [replayCabinWrist(-1, left), replayCabinWrist(1, right)], body = replayCabinBody(wrists, head);
      for (let i = 0; i < bent.length; i += torso.stride) bent.set(replayCabinBodyAt(body, torso.values.slice(i, i + 3)), i);
      gl.bindBuffer(gl.ARRAY_BUFFER, parts.torso.corners);
      gl.bufferData(gl.ARRAY_BUFFER, bent, gl.DYNAMIC_DRAW);
      const mesh = buildReplayCabinArms(wrists, body), { values, order, stride } = mesh;
      for (let i = 0; i < values.length; i += stride) values[i + 9] = Math.max(.08, Math.min(.5, .24 + .16 * values[i + 4] + 1.1 * (values[i] + .02)));
      gl.bindBuffer(gl.ARRAY_BUFFER, arms.corners);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.DYNAMIC_DRAW);
      if (arms.count !== order.length) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, arms.order);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(order), gl.STATIC_DRAW);
        arms.count = order.length;
      }
      const presser = folds ? replayCabinSwitches[folds].side < 0 ? hands.left : hands.right : null, pressing = presser?.press > 0;
      if (pressing) {
        const { closed, open, bent: hand, hand: { corners } } = fold(folds), straight = Math.min(1, presser.press * 1.6);
        for (let i = 0; i < hand.length; i++) hand[i] = closed[i] + (open[i] - closed[i]) * straight;
        gl.bindBuffer(gl.ARRAY_BUFFER, corners);
        gl.bufferData(gl.ARRAY_BUFFER, hand, gl.DYNAMIC_DRAW);
      }
      gl.useProgram(shader.program);
      showDial({ ...dial, gear: (hands.left.gear ?? -1) > 0 ? 3 : 2, clutch: feet.clutch, gas: feet.gas });
      showMirror();
      gl.uniform1i(shader.at('picture'), 2);
      gl.uniform1i(shader.at('behind'), 3);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, prints);
      gl.activeTexture(gl.TEXTURE0);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, fittings);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(shader.at('prints'), 4);
      gl.uniform1i(shader.at('fittings'), 5);
      gl.uniform3fv(shader.at('needles'), replayCabinNeedles(dial));
      gl.uniform4fv(shader.at('projection'), projection);
      gl.uniform3fv(shader.at('origin'), origin);
      gl.uniformMatrix3fv(shader.at('axes'), false, axes.flat());
      for (const [name, value] of [['eye', eye], ['paint', paint], ['light', light], ['airSky', air.sky], ['airHorizon', air.horizon], ['airGround', air.ground]]) gl.uniform3fv(shader.at(name), value);
      const lamps = replayCabinLamps({ air, place, heading, light, sun });
      gl.uniform3fv(shader.at('ways[0]'), lamps.flatMap(({ way }) => way));
      gl.uniform3fv(shader.at('colors[0]'), lamps.flatMap(({ color }) => color));
      // What is nearest goes first, so that little is painted only to be covered.
      draw(arms, still);
      draw(pressing && presser === hands.left ? folding.hand : parts.hand, left);
      draw(pressing && presser === hands.right ? folding.hand : parts.hand, right);
      if (!own) draw(parts.head, replayCabinHeadPart(head));
      draw(parts.legs, still);
      draw(parts.torso, still);
      draw(parts.wheel, wheelPart(turn));
      draw(parts.shoe, shoes.left);
      draw(parts.shoe, shoes.right);
      for (const name in parts.pedals) draw(parts.pedals[name], replayCabinPedalPart(name, feet[name]));
      draw(parts.handbrake, replayCabinBrakePart(hands.left.pull ?? 0));
      draw(parts.shift, replayCabinShiftPart(hands.left.gear ?? -1));
      if (folds) {
        draw(fold(folds).plate, still);
        draw(folding.lever, replayCabinSwitchPart(flip, folds));
      }
      draw(parts.cabin, still);
      // The panes come last, over what is seen through them.
      gl.depthMask(false);
      draw(parts.glass, still);
      gl.depthMask(true);
    },
  };
}
