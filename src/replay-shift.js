// Use the garage's lens names. "onboard" is the bonnet camera, distinct from the cockpit.
const replayShiftSeats = {
  cockpit: 'shiftCockpit',
  road: 'replayRoadSeat',
  onboard: 'shiftBonnet',
  rear: 'shiftRear',
};

// Keep the lens still through both dissolves. Move only after the real car is gone.
function replayShiftAt(course, time) {
  const start = Math.max(0, course.points[0].t), end = Math.min(course.duration, course.points.at(-1).t);
  const progress = (time - start) / Math.max(.001, end - start);
  const edge = Math.min(progress, 1 - progress);
  const ease = value => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  };
  return { mix: ease((edge - .09) / .065), lift: ease((edge - .17) / .16),
    orbit: ease((progress - .27) / .46) };
}

// One take for the whole 3D part: the lens that circles the car also drops in low behind it where it slid the furthest,
// and climbs to look down on the course at another time. `slides` is how far the car slid at each point of the course.
function planShiftTour(course, slides = []) {
  const start = Math.max(0, course.points[0].t), span = Math.min(course.duration, course.points.at(-1).t) - start;
  // Both moves stay within the stretch that is fully 3D.
  let low = start + span * .5, deepest = 0;
  for (const [i, { t }] of course.points.entries()) {
    const progress = (t - start) / span, slide = Math.abs(slides[i] ?? 0);
    if (progress >= .4 && progress <= .6 && slide > deepest) {
      deepest = slide;
      low = t;
    }
  }
  const half = Math.max(.7, Math.min(2.8, span * .07));
  const high = start + span * ((low - start) / span < .5 ? .62 : .38);
  // Behind the car is where it came from, not where its nose points, and is followed without ever turning back.
  const rate = 30, lead = .5, from = low - half - lead, behind = [];
  for (let i = 0; i <= Math.ceil((half + lead) * 2 * rate); i++) {
    const time = from + i / rate, a = replayPoseAt(course, time - lead), b = replayPoseAt(course, time + lead);
    const last = behind.at(-1);
    let yaw = Math.hypot(b.x - a.x, b.z - a.z) > .05 ? Math.atan2(b.z - a.z, b.x - a.x) : last ?? replayPoseAt(course, time).heading;
    if (last !== undefined) yaw = last + Math.atan2(Math.sin(yaw - last), Math.cos(yaw - last));
    behind.push(yaw);
  }
  const smooth = behind.map((_, i) => {
    const near = behind.slice(Math.max(0, i - 12), i + 13);
    return near.reduce((sum, yaw) => sum + yaw, 0) / near.length;
  });
  // Start from the turn of the circling lens that is nearest, so that it swings the short way round.
  const circling = -Math.PI / 2 + 2 * Math.PI * replayShiftAt(course, low).orbit;
  const middle = smooth[Math.round((half + lead) * rate)];
  const turns = Math.round((circling - middle) / (2 * Math.PI)) * 2 * Math.PI;
  return { low, high, half, from, rate, behind: smooth.map(yaw => yaw + turns) };
}

// How far into each move of the tour the lens is at `time`, and the way it faces from behind the car.
function replayTourAt(plan, time) {
  const part = (center, half) => {
    const t = Math.max(0, Math.min(1, 1.5 * (1 - Math.abs(time - center) / half)));
    return t * t * (3 - 2 * t);
  };
  const at = Math.max(0, Math.min(plan.behind.length - 1, (time - plan.from) * plan.rate)), i = Math.floor(at);
  const next = plan.behind[Math.min(plan.behind.length - 1, i + 1)];
  // The climb is the longer way, so it is given longer.
  return { low: part(plan.low, plan.half), high: part(plan.high, plan.half * 1.7), behind: plan.behind[i] + (next - plan.behind[i]) * (at - i) };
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
  const low = tour?.low ?? 0, high = tour?.high ?? 0;
  const pose = replayPoseAt(course, time);
  // Smooth only the camera target. Leave the garage's corrected trajectory intact.
  let x = 0, z = 0, weight = 0;
  for (let i = -4; i <= 4; i++) {
    const point = replayPoseAt(course, time + i / 30);
    if (point.gap) continue;
    const w = 5 - Math.abs(i);
    x += point.x*w;
    z += point.z*w;
    weight += w;
  }
  x = weight ? x/weight : pose.x;
  z = weight ? z/weight : pose.z;
  const circling = -Math.PI / 2 + 2 * Math.PI * orbit;
  const yaw = circling + low * (tour ? tour.behind - circling : 0);
  const around = 1.25 - .76 * lift, away = 4.8 - 1.9 * lift;
  const pitch = around + low * (.24 - around) + high * (1.4 - around);
  const focal = groundFocalLength(width, height);
  const distance = (away + low * (2.4 - away) + high * (11 - away)) * Math.max(.8, size) * Math.max(1, height / width);
  const radius = distance * Math.cos(pitch);
  const view = aimedReplayCamera(pose, x - radius * Math.cos(yaw), .12*size + distance*Math.sin(pitch),
    z - radius*Math.sin(yaw), yaw, pitch, 0, focal);
  if (lift === 1) return view;
  const source = replaySourceCamera(course, width, height);
  const camera = (a,b,c) => {
    const target = view.camera(a,b,c);
    return source(a,b,c).map((value, i) => value + lift*(target[i]-value));
  };
  return { ...view, camera };
}

// Only cut away while fully in 3D. The approach and return always use the
// original calibrated camera. Divide the middle third into three equal shots.
function replayShiftShot(course, time) {
  const start = Math.max(0, course.points[0].t);
  const span = Math.min(course.duration, course.points.at(-1).t) - start;
  const progress = (time - start) / span;
  if (!(progress >= .33 && progress <= .67)) return -1;
  return Math.min(2, Math.floor((progress - .33) * 3 / .34));
}

function replayShiftShotTime(course, index) {
  const start = Math.max(0, course.points[0].t);
  const span = Math.min(course.duration, course.points.at(-1).t) - start;
  return start + span * (.33 + (index + .5) * .34 / 3);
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
  const breadth = Math.max(.92, Math.min(1.1, course.breadth / .43));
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
