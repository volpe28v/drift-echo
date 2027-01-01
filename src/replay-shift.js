// Use the garage's lens names. The bonnet camera is not offered: it shows each body's bonnet from too near.
const replayShiftSeats = {
  cockpit: 'shiftCockpit',
  eyes: 'replayEyesSeat',
  road: 'replayRoadSeat',
  rear: 'shiftRear',
};

// The footage gives way to the 3D car, and comes back, as a share of the drive: up to this many seconds of it. A longer
// drive keeps to the clock of one this long, so that the car turns to 3D about five seconds in, and not after a tenth
// of however long the video is. What a longer drive gains goes to the 3D part.
const replayShiftPace = 40;
function replayShiftClock(course) {
  const start = Math.max(0, course.points[0].t), end = Math.min(course.duration, course.points.at(-1).t);
  const span = Math.max(.001, end - start);
  return { start, end, span, pace: Math.min(span, replayShiftPace) };
}

// Keep the lens still through both dissolves. Move only after the real car is gone.
function replayShiftAt(course, time) {
  const { start, end, span, pace } = replayShiftClock(course);
  const edge = Math.min(time - start, end - time) / pace;
  const ease = value => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  };
  return { mix: ease((edge - .09) / .065), lift: ease((edge - .17) / .16),
    orbit: ease((time - start - .27 * pace) / (span - .54 * pace)) };
}

// How far the chosen place has come in around the 3D car, from the floor that was filmed (0) to the place alone (1), and
// back again before the footage returns. It starts once the lens is on its way, when the real car is long gone, and is
// done before the first of the cameras takes over, so that every camera is in the one place for as long as it has.
function replayPlaceAt(course, time) {
  const { start, end, pace } = replayShiftClock(course);
  const t = Math.max(0, Math.min(1, (Math.min(time - start, end - time) / pace - .19) / .12));
  return t * t * (3 - 2 * t);
}

// Cuts the picture of the place down to as much of it as there is yet: it spreads from the car at `x` and `y` outward.
// Its edge is as wide as the picture, so that what stands there comes up softly and is nowhere cut by a line.
function spreadReplayPlace(ctx, x, y, share) {
  const { width, height } = ctx.canvas;
  const reach = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)), edge = Math.hypot(width, height), steps = 12;
  const spread = ctx.createRadialGradient(x, y, 0, x, y, reach);
  for (let i = 0; i <= steps; i++) {
    const t = Math.max(0, Math.min(1, (share * (reach + edge) - reach * i / steps) / edge));
    spread.addColorStop(i / steps, `rgba(0,0,0,${(t * t * (3 - 2 * t)).toFixed(4)})`);
  }
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = spread;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

// The views of the one take, in the order the lens passes through them. `turn` is how far round from straight behind the
// car the lens looks, `aim` the point of the car it looks at (along and across, in car lengths), and `first` the order
// in which they are kept when the drive is too short for all of them. The view from above keeps the circling lens's
// own heading, so that the floor does not spin under it.
const shiftTourViews = [
  { name: 'chase', first: 0, turn: 0, pitch: .24, distance: 2.4, aim: [0, 0] },
  { name: 'tyre', first: 4, turn: .55, pitch: .2, distance: .85, aim: [-.3, -.2] },
  { name: 'beside', first: 3, turn: Math.PI / 2, pitch: .1, distance: 1.25, aim: [0, 0] },
  { name: 'front', first: 2, turn: Math.PI, pitch: .13, distance: 2.1, aim: [.1, 0] },
  { name: 'above', first: 1, pitch: 1.45, distance: 9, aim: [0, 0] },
];

// One take for the whole 3D part: the lens that circles the car also chases it, closes on a rear tyre, runs beside it,
// meets it head on and climbs to look down on the course. The view from the front, or the chase when the drive is too
// short for that, falls where the car slid the furthest. `slides` is how far it slid at each point of the course.
// By itself the take leaves the circling lens and comes back to it, between the footage. As one `shot` among others
// it is cut into and out of, so it runs from its first view to its last over the shot's `start` and `span`; `solid`
// says the movie has no footage.
function planShiftTour(course, slides = [], shot = null) {
  const { start: first, span: whole, pace } = replayShiftClock(course);
  const start = shot?.start ?? first + pace * .3, span = shot?.span ?? whole - pace * .6, rate = 30;
  const kept = shiftTourViews.filter(view => view.first < Math.max(1, Math.floor(span / 3.5)));
  const step = span / (shot ? Math.max(1, kept.length - 1) : kept.length + 1);
  let deepest = 0, at = start + span / 2;
  for (const [i, { t }] of course.points.entries()) {
    const slide = Math.abs(slides[i] ?? 0);
    if (t >= start && t <= start + span && slide > deepest) [deepest, at] = [slide, t];
  }
  const star = kept.findIndex(view => view.name === (kept.length > 2 ? 'front' : 'chase'));
  const slot = Math.max(0, Math.min(kept.length - 1, Math.round((at - start) / step) - (shot ? 0 : 1)));
  const order = kept.map((_, i) => kept[(i + star - slot + kept.length * 2) % kept.length]);
  const stops = !shot ? [null, ...order, null] : order.length > 1 ? order : [order[0], order[0]];
  const circling = shot?.solid ? replaySolidAt : replayShiftAt;
  // The way the car goes, which is not where its nose points, followed without ever turning back.
  const count = Math.ceil(span * rate), lead = .5, going = [];
  for (let i = 0; i <= count; i++) {
    const time = start + i / rate, a = replayPoseAt(course, time - lead), b = replayPoseAt(course, time + lead);
    const last = going.at(-1);
    let yaw = Math.hypot(b.x - a.x, b.z - a.z) > .05 ? Math.atan2(b.z - a.z, b.x - a.x) : last ?? replayPoseAt(course, time).heading;
    if (last !== undefined) yaw = last + replayTurn(yaw - last);
    going.push(yaw);
  }
  const ease = value => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  };
  const frames = [];
  let swing = 0;
  for (let i = 0; i <= count; i++) {
    const time = start + i / rate, place = Math.min(stops.length - 1 - 1e-9, (time - start) / step), k = Math.floor(place);
    const from = stops[k], to = stops[k + 1];
    // Each view is held, then left for the next. The climb and the descent are the long way, so they are given longer.
    const slow = from?.name === 'above' || to?.name === 'above' ? .85 : .55;
    const share = ease((place - k - (1 - slow) / 2) / slow);
    const blend = pick => pick(from) + (pick(to) - pick(from)) * share;
    const follow = blend(view => view?.turn === undefined ? 0 : 1);
    const turn = blend(view => view?.turn ?? (view === from ? to : from)?.turn ?? 0);
    const near = going.slice(Math.max(0, i - 12), i + 13);
    const wanted = near.reduce((sum, yaw) => sum + yaw, 0) / near.length + turn
      - (-Math.PI / 2 + 2 * Math.PI * circling(course, time).orbit);
    // While the lens is all the car's or all its own, any whole turn is the same view: take the nearest. In between,
    // keep to the one it set out on, so that it swings the short way round and never whips.
    swing = follow === 0 || follow === 1 ? replayTurn(wanted) : swing + replayTurn(wanted - swing);
    frames.push([follow * swing, blend(view => view ? 1 : 0), blend(view => view?.pitch ?? 0), blend(view => view?.distance ?? 0),
      blend(view => view?.aim[0] ?? 0), blend(view => view?.aim[1] ?? 0)]);
  }
  return { start, step, rate, order: order.map(view => view.name), frames };
}

// The shortest way round to an angle.
function replayTurn(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

// Where the tour has the lens at `time`: how far it has turned from the circling lens, how much of the view is the
// tour's (`weight`), and that view's pitch, distance and aim. Outside the tour it is the circling lens alone.
function replayTourAt(plan, time) {
  const at = (time - plan.start) * plan.rate, i = Math.floor(at);
  if (!(at >= 0 && i < plan.frames.length - 1)) return { turn: 0, weight: 0, pitch: 0, distance: 0, aim: [0, 0] };
  const a = plan.frames[i], b = plan.frames[i + 1], part = at - i;
  const [, weight, pitch, distance, along, across] = a.map((value, n) => value + (b[n] - value) * part);
  return { turn: a[0] + replayTurn(b[0] - a[0]) * part, weight, pitch, distance, aim: [along, across] };
}

// Recover the original ground plane in camera space. The two in-plane axes
// include perspective depth, so floor and car use exactly the same mapping.
function replaySourceCamera(course, width, height) {
  const { origin, projection, carLength } = course;
  const sx = width / (course.sourceWidth || width), sy = height / (course.sourceHeight || height);
  const focal = groundFocalLength(width, height);
  function local(x, z) {
    const u = origin.x + x * carLength, v = origin.y + z * carLength;
    const [a, b, w] = projection ? projection.imagePlane(u, v) : [u, v, 1];
    return [a * sx - width * w / 2, height * w / 2 - b * sy, focal * w];
  }
  const center = local(0, 0);
  const axis = point => point.map((value, i) => value - center[i]);
  const x = axis(local(1, 0)), z = axis(local(0, 1));
  const scale = Math.hypot(...x);
  const up = [x[1]*z[2] - x[2]*z[1], x[2]*z[0] - x[0]*z[2], x[0]*z[1] - x[1]*z[0]];
  const norm = Math.hypot(...up);
  if (!(scale > 0 && norm > 0)) throw new Error('Invalid source camera');
  return (across, height, along) => center.map((value, i) =>
    (value + across*x[i] + along*z[i]) / scale + height*up[i]/norm);
}

function replayShiftCamera(course, time, width, height, shift, size) {
  const { lift, orbit, tour } = shift;
  const weight = tour?.weight ?? 0, [along, across] = tour?.aim ?? [0, 0];
  const pose = replayPoseAt(course, time);
  // Smooth only the camera target. Leave the garage's corrected trajectory intact.
  let x = 0, z = 0, total = 0;
  for (let i = -4; i <= 4; i++) {
    const point = replayPoseAt(course, time + i / 30);
    if (point.gap) continue;
    const w = 5 - Math.abs(i), cos = Math.cos(point.heading), sin = Math.sin(point.heading);
    // The tour may look at a part of the car, a rear tyre say, in place of its middle.
    x += (point.x + weight * size * (along * cos - across * sin)) * w;
    z += (point.z + weight * size * (along * sin + across * cos)) * w;
    total += w;
  }
  x = total ? x/total : pose.x;
  z = total ? z/total : pose.z;
  const yaw = -Math.PI / 2 + 2 * Math.PI * orbit + (tour?.turn ?? 0);
  const around = 1.25 - .76 * lift, away = 4.8 - 1.9 * lift;
  const pitch = around + weight * ((tour?.pitch ?? 0) - around);
  const focal = groundFocalLength(width, height);
  const distance = (away + weight * ((tour?.distance ?? 0) - away)) * Math.max(.8, size) * Math.max(1, height / width);
  const radius = distance * Math.cos(pitch);
  const view = aimedReplayCamera(pose, x - radius * Math.cos(yaw), .12*size + distance*Math.sin(pitch),
    z - radius*Math.sin(yaw), yaw, pitch, 0, focal);
  if (lift === 1) return view;
  const source = replaySourceCamera(course, width, height);
  const camera = (a,b,c) => {
    const target = view.camera(a,b,c);
    return source(a,b,c).map((value, i) => value + lift*(target[i]-value));
  };
  // Between the two lenses the eye is where neither has it. `seen` tells, for a place that asks where it is seen from.
  const origin = camera(0, 0, 0), back = replayLensBack(...[camera(1, 0, 0), camera(0, 1, 0), camera(0, 0, 1)]
    .map(step => step.map((value, i) => value - origin[i])));
  return { ...view, camera, seen: back.map(row => -row.reduce((sum, value, i) => sum + value * origin[i], 0)) };
}

// The way of the lens into the chosen place, from the first sign of the place until the lens is free of the camera that
// filmed, and the same for the way out: where its eye is at each of the `eyes`, in the seconds `in` from that end of the
// drive. `at` is how far in `time` is, `end` how long the way is, and `fade` how long a thing may take to come up on it.
// All of it follows from the time alone, so a moment looks the same whichever was drawn before it.
const replayPassages = new WeakMap();
function replayShiftPassage(course, time, width, height, size, plan = null) {
  const { start, end, pace } = replayShiftClock(course), out = time - start > end - time;
  const from = .19 * pace, to = .33 * pace, steps = Math.ceil((to - from) * 15);
  const key = [width, height, size, start, end].join(' ');
  let kept = replayPassages.get(course.points);
  if (kept?.key !== key || kept.plan !== plan) replayPassages.set(course.points, kept = { key, plan, ways: [] });
  const eyes = kept.ways[Number(out)] ??= Array.from({ length: steps }, (_, i) => {
    const into = from + (to - from) * i / steps, at = out ? end - into : start + into;
    const shift = { ...replayShiftAt(course, at), tour: plan && replayTourAt(plan, at) };
    return { in: into, eye: replayShiftCamera(course, at, width, height, shift, size).seen };
  }).filter(({ eye }) => eye);
  return { eyes, at: Math.min(time - start, end - time), step: (to - from) / steps, end: to, fade: Math.min(.5, .02 * pace) };
}

// The light on the 3D car in a movie with footage. Where it meets the footage it looks as dark as it was `filmed`, and while
// the lens is away from there it comes a little of the way to its paint, slowly enough that nobody sees it change.
// The 3D car has shade, black glass and black parts of its own, so the light goes only a little of the way down: dimmed by
// all that was filmed, or by half of it, a dark car came out nearly black.
function replayShiftDimmed(filmed, lift) {
  return filmed ? { light: filmed.light ** (.3 - .1 * lift), vivid: filmed.vivid ** (1 - .5 * lift) } : null;
}

// The 3D part is divided evenly among as many shots as there are cameras. Between the footage it is the middle of the
// drive, a third of a short one, because the approach and the return always use the original calibrated camera.
// Without footage it is the whole drive.
function replayShiftShots(course, footage) {
  const { start, span, pace } = replayShiftClock(course);
  return footage ? { from: start + pace * .33, part: span - pace * .66 } : { from: start, part: span };
}

function replayShiftShot(course, time, count = 3, footage = true) {
  const { from, part } = replayShiftShots(course, footage);
  if (!(time >= from && time <= from + part)) return -1;
  return Math.min(count - 1, Math.floor((time - from) * count / part));
}

// When a shot starts, and how long it is.
function replayShiftShotSpan(course, index, count = 3, footage = true) {
  const { from, part } = replayShiftShots(course, footage);
  return { start: from + index * part / count, span: part / count };
}

function replayShiftShotTime(course, index, count = 3, footage = true) {
  const { start, span } = replayShiftShotSpan(course, index, count, footage);
  return start + span / 2;
}

// With `glide` a movie does not cut from one camera to the next: the lens flies there, for this many seconds around
// the moment of the cut. A short shot gives up less than half of itself, so that every camera still has a while alone.
const replayGlideTakes = 1.4;

// The two shots the lens is between at `time`, and how far it has come: nothing while one camera has the picture.
// Also when it leaves (`start`), when it would have cut (`middle`) and when it arrives (`end`).
function replayGlideAt(course, time, count = 3, footage = true) {
  const { from, part } = replayShiftShots(course, footage), span = part / count;
  const half = Math.min(replayGlideTakes, span * .45) / 2, cut = Math.round((time - from) / span);
  if (!(cut >= 1 && cut <= count - 1 && half > 0)) return null;
  const middle = from + cut * span, passed = (time - middle + half) / (2 * half);
  if (!(passed > 0 && passed < 1)) return null;
  return { from: cut - 1, to: cut, weight: passed * passed * (3 - 2 * passed), start: middle - half, middle, end: middle + half };
}

// How far the lens turns between two cameras: `round` the car, `aside` from looking at it, and `ahead` as it looks
// itself. Each is the short way, or goes on from the turns `kept` of a moment nearby: chosen anew at each moment, the short
// way between two cameras on opposite sides of the car would change sides, and the lens would jump across the car.
function replayGlideTurns(from, to, pose, kept = null) {
  const side = ({ eye }) => Math.atan2(eye[2] - pose.z, eye[0] - pose.x);
  const round = side(to) - side(from), ahead = to.yaw - from.yaw;
  const turn = (angle, way = 0) => way + replayTurn(angle - way);
  return { round: turn(round, kept?.round), aside: turn(ahead - round, kept?.aside), ahead: turn(ahead, kept?.ahead) };
}

// The moments through which the turns are followed from the cut at `middle` to `time`, the last of them near `time`: a car
// can spin more than half round during a flight, but not from one of these to the next. They stand still as `time` goes
// on. Where the tracking comes back after a gap the car is elsewhere at once, so on the far side of that they begin anew.
function replayGlideMoments(course, middle, time) {
  const step = time < middle ? -.1 : .1;
  let moment = middle;
  course.points.forEach(({ t }, i) => {
    if (!(i && t - course.points[i - 1].t > replayGap)) return;
    if (step > 0 && t > moment && t <= time) moment = t;
    // On the way back the far side is the last moment before the return.
    if (step < 0 && t <= moment && t > time) moment = Math.max(time, t - 1e-6);
  });
  return Array.from({ length: Math.floor((time - moment) / step) + 1 }, (_, i) => moment + i * step);
}

// The eye on its way between two cameras, both taken at the same moment so that each keeps up with the car meanwhile.
// It goes round the car and not through it, and what the two had of the car in their pictures stays in the picture.
// A camera with a `view` of its own is on the car, and one that is 'placed' is not, even right above it. The lens comes
// round to its side of the car while it is still away from it, then goes in to it, and it leaves one the other way.
// Between two of them it goes straight.
function mixReplayEyes(from, to, weight, pose, turns = replayGlideTurns(from, to, pose)) {
  const away = ({ eye }) => Math.hypot(eye[0] - pose.x, eye[2] - pose.z), near = away(from), far = away(to);
  const mix = (a, b, share = weight) => a + (b - a) * share;
  const [leaves, boards] = [from, to].map(({ view }) => view !== 'placed');
  if (leaves && boards) {
    return { eye: from.eye.map((value, i) => mix(value, to.eye[i])), yaw: from.yaw + turns.ahead * weight,
      pitch: mix(from.pitch, to.pitch), tilt: mix(from.tilt, to.tilt), lens: mix(from.lens, to.lens) };
  }
  // Away from the car the lens looks at it: it turns to the view from the car late, and away from that view early.
  const late = boards ? weight ** 2 : leaves ? 1 - (1 - weight) ** 2 : weight;
  const radius = mix(near, far), angle = Math.atan2(from.eye[2] - pose.z, from.eye[0] - pose.x) + turns.round * late;
  return {
    eye: [pose.x + radius * Math.cos(angle), mix(from.eye[1], to.eye[1]), pose.z + radius * Math.sin(angle)],
    yaw: from.yaw + (turns.round + turns.aside) * late,
    pitch: mix(from.pitch, to.pitch, late), tilt: mix(from.tilt, to.tilt, late), lens: mix(from.lens, to.lens),
  };
}

// How the car is drawn on the way. A camera on the car shows it opened with its cabin, or leaves it out, and it stays
// so while the lens is still by that camera. Tells the view to draw it as, and the view that comes `over` that with
// its `share` of the picture: the one dissolves into the other, where a cut would have changed the car at once.
// Each of the `ends` has the `view` its own camera draws the car as.
function replayGlideDress(ends, eye, weight, scale) {
  const ease = value => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  };
  const [first, second] = ends.map(end => end.view);
  let share = 0;
  if (first !== second && first !== 'placed' && second !== 'placed') share = ease((weight - .35) / .3);
  else if (first !== second) {
    const seat = ends[first === 'placed' ? 1 : 0].eye;
    const left = ease((Math.hypot(...eye.eye.map((value, i) => value - seat[i])) / scale - .05) / .3);
    share = first === 'placed' ? 1 - left : left;
  }
  return share <= 0 ? { view: first } : share >= 1 ? { view: second } : { view: first, over: second, share };
}

// A movie without the footage is in 3D from its first frame, and the lens circles the car once over the whole drive.
function replaySolidAt(course, time) {
  const start = Math.max(0, course.points[0].t), end = Math.min(course.duration, course.points.at(-1).t);
  return { mix: 1, lift: 1, orbit: Math.max(0, Math.min(1, (time - start) / Math.max(.001, end - start))) };
}

// At a dissolve the filmed and synthetic cars share one smoke pass. Drawing
// after the blend keeps the same clouds alive even on a completely real frame.
function paintShiftSmoke(ctx, course, car, puffs, time, scale) {
  const { width, height } = ctx.canvas;
  const camera = replaySourceCamera(course, width, height);
  const visible = replaySmokeAt(puffs, time, camera, scale);
  if (!visible.length) return;
  const pose = replayPoseAt(course, time);
  car.paint(ctx, ([x,y,z]) => camera(pose.x + x*scale, y*scale, pose.z + z*scale), {
    hidden: true, heading: pose.heading, smoke: visible, light: [1,1,1], lit: false,
    focal: groundFocalLength(width, height), near: .12, reach: 34,
  });
}

// Laid over the footage, the 3D car wears a color no car is painted in, so the two are told apart at a glance.
const shiftComparePaint = [.84, .96, .70, .90, 1.08].map(shade =>
  `rgb(${[255, 64, 212].map(value => Math.min(255, Math.round(value * shade))).join(', ')})`);

// Fit the model in the original lens at the selected frame. Measure along
// the cutout's long axis so a diagonal car doesn't grow with its bounding box.
function fitShiftScale(course, selection, model) {
  const seen = selection.detectedRectangle;
  const fallback = course.carScale ?? 1;
  if (!seen?.usable || !(seen.length > 0)) return fallback;
  const pose = replayPoseAt(course, selection.time);
  if (pose.gap) return fallback;
  const { sourceWidth: w, sourceHeight: h } = course;
  const camera = replaySourceCamera(course, w, h), focal = groundFocalLength(w, h);
  const cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
  const ax = Math.cos(seen.heading), ay = Math.sin(seen.heading);
  const breadth = replayBreadthScale(course);
  // The initial cutout can include floor markings. Bound its extent by
  // the projected corners of the fitted 3D box when available.
  const box = selection.groundRectangle;
  let length = seen.length;
  if (box?.usable && box.frame?.length) {
    const ends = box.frame.map(p => p.x*ax + p.y*ay);
    length = Math.min(length, Math.max(...ends) - Math.min(...ends));
  }
  const mesh = readLiveryMesh(model);
  let scale = 1;
  // A second pass accounts for the changing depth of the nearest surfaces.
  for (let pass = 0; pass < 2; pass++) {
    let min = Infinity, max = -Infinity;
    for (const face of mesh) {
      for (const [along, up, across] of face.corners) {
        const [x,y,z] = camera(pose.x + scale * (along*cos - across*breadth*sin),
          scale*up, pose.z + scale * (along*sin + across*breadth*cos));
        if (!(z > 0)) return fallback;
        const pixel = focal * (x*ax - y*ay) / z;
        min = Math.min(min, pixel);
        max = Math.max(max, pixel);
      }
    }
    scale *= length / (max - min);
    if (!(scale >= .5 && scale <= 1.5)) return fallback;
  }
  return Math.round(scale * 100) / 100;
}
