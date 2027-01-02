// The chasing car's paint, apart from any the car ahead wears.
const replayChaserPaint = '#3d4a57';

// How far each view leans into a bend, relative to how far the body rolls out of it.
// The body rolls far, to be seen from outside. A camera on it leans less than that, or the road would tip too much.
const replayViewLean = { onboard: .7, road: .7, rear: -.7, chase: .14 };

// Cameras fixed to the car: their place in car lengths, the downward pitch, and the lens.
// Nobody can look further back than `reach`, where the opened car would show.
// The cockpit is filmed from the cage, over the driver's shoulder.
// A picture as tall as it is wide would show much of the roof there, and looks down by `low` more.
// The road view leaves the car out, and the wheel view looks along its right side instead of into the bend.
const replayMounts = {
  cockpit: { along: -.115, up: .285, across: .008, pitch: .35, low: .14, lens: .42, turn: .06, reach: 100 * replayRadians },
  onboard: { along: .09, up: .34, across: 0, pitch: .15, lens: .61, reach: 95 * replayRadians },
  road: { along: .30, up: .20, across: 0, pitch: .18, lens: .61 },
  wheel: { along: -.78, up: .20, across: .40, pitch: .12, lens: .61, turn: -.24 },
  // Look back along the road just driven, where the smoke hangs, not along the tail of a sliding car.
  rear: { along: -.40, up: .30, across: 0, pitch: .13, lens: .61, back: true },
  // What the mirror of the cockpit shows, along the tail of the car. A sliding car leaves its smoke at the side, out of
  // the sight of a mirror that is fixed, so this one turns a share of the way toward it.
  mirror: { along: .03, up: .29, across: 0, pitch: .10, lens: .38, turn: Math.PI, trail: .5 },
  // The driver's own eyes, in the helmet: where they are while the head is upright. They go wherever the head goes, see
  // about as wide as the opening of a helmet lets a person see, and are pressed back by `surge` car lengths for each
  // radian the body squats as it pulls away, and forward as it dives. What is nearer to them than `near` is not drawn.
  eyes: { along: -.064, up: .262, across: .086, pitch: .04, low: .1, lens: .46, reach: 100 * replayRadians, surge: .06, near: .006 },
};

// The seats that are inside the cabin, with all of it drawn around them: the camera on the cage and the driver's eyes.
const replayInCabin = view => view === 'cockpit' || view === 'eyes';

// The cabin is the same in every car. In a tall one all of it stands higher by `rise`, with the seat, the driver, the dash and
// the roof: the bonnet of such a car is as much higher, and from where the others sit nobody would see the road over it.
// What is fixed in the cabin goes up with it: the two seats, and what the mirrors show.
const replayMountOf = (name, rise = 0) => rise && (replayInCabin(name) || name === 'mirror') ? { ...replayMounts[name], rise } : replayMounts[name];

// The seats of the car that chases, after the driver's own, and the camera of the car ahead that each is like.
const replayChaserSeats = { tandemCockpit: 'cockpit', tandemEyes: 'eyes', tandemRoad: 'road', tandemWheel: 'wheel', tandemRear: 'rear', tandemMirror: 'mirror' };

// Follow the direction of travel rather than the nose, so a drifting car shows its angle.
// The camera swings round a beat late, but only by a limited angle so a fast spin cannot leave it behind.
function replayFollowAt(course, time) {
  const pose = replayPoseAt(course, time);
  if (!Number.isFinite(pose.follow)) return pose.heading;
  const earlier = replayPoseAt(course, Math.max(course.points[0].t, time - .25));
  const lag = pose.gap || earlier.gap ? 0 : driftAngleDelta(toDegrees(earlier.follow), toDegrees(pose.follow));
  const body = toDegrees(pose.heading);
  // Limit the angle last, because smoothing and lag also open it up when the body rotates quickly.
  const slide = driftAngleDelta(toDegrees(pose.follow) + 12 * Math.tanh(lag / 12), body);
  return (body + limitReplaySlide(slide)) * replayRadians;
}

// Look toward where the car was a moment ago. The trail bends in a corner, so straight back would miss the smoke.
function replayTrailAt(course, time) {
  const pose = replayPoseAt(course, time);
  // The tail's direction decides only while the car has barely moved.
  let x = -.3 * Math.cos(pose.heading), z = -.3 * Math.sin(pose.heading);
  for (const ago of [.3, .6, .9]) {
    const past = replayPoseAt(course, time - ago);
    x += past.x - pose.x;
    z += past.z - pose.z;
  }
  return Math.atan2(z, x);
}

// A second car chases the first through the same line, as two cars drift in tandem: it takes each place and angle
// a moment after the car ahead, closes up to its door while that one slides deep, and drops back as it straightens.
// Before the car ahead has driven that far, the chaser waits in line behind where it set off.
function replayChaserAt(course, time, carScale) {
  const { points } = course;
  const lead = replayPoseAt(course, time);
  let slide = 0;
  for (const ago of [0, .15, .3, .45]) {
    const past = replayPoseAt(course, time - ago);
    if (Number.isFinite(past.travel)) slide += Math.abs(Math.sin(past.heading - past.travel)) / 4;
  }
  const room = (1.75 - .65 * Math.min(1, slide / .6)) * carScale;
  const behind = lead.distance - room;
  const first = points[0];
  if (behind <= first.distance) {
    const back = first.distance - behind;
    return { ...first, x: first.x - Math.cos(first.heading) * back, z: first.z - Math.sin(first.heading) * back, roll: 0, pitch: 0, at: first.t };
  }
  let low = 0, high = points.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (points[middle].distance <= behind) low = middle;
    else high = middle - 1;
  }
  const from = points[low], to = points[Math.min(points.length - 1, low + 1)];
  const span = to.distance - from.distance;
  const at = span > 0 ? from.t + (to.t - from.t) * (behind - from.distance) / span : from.t;
  return { ...replayPoseAt(course, at), at };
}

// A camera bolted to the cage goes with the car in everything, and trembles with the road the faster the car goes.
// The tremble is a fixed function of the time, so that a video made twice is the same video.
function replayMountShakeAt(time, poseAt, scale) {
  const before = poseAt(time - .05), after = poseAt(time + .05);
  const speed = before.gap || after.gap ? 0 : Math.hypot(after.x - before.x, after.z - before.z) / (.1 * scale);
  const rough = Math.min(1, speed / 4);
  const wave = (a, b, c) => Math.sin(time * a) * .5 + Math.sin(time * b + 1.3) * .3 + Math.sin(time * c + 2.1) * .2;
  return { up: wave(71, 113, 167) * .0009 * rough, nod: wave(59, 97, 139) * .003 * rough,
    tip: wave(47, 83, 151) * .003 * rough };
}

// How much of its roll a car shows to the driver who sits in it. Seen from outside the body rolls far, for the weight
// to be read; from the seat the whole cabin and bonnet turn at once, and that much would be too strong.
const replaySeatRoll = .5;

const replayMountPitch = ({ pitch, low = 0 }, width, height) => pitch + low * Math.max(0, Math.min(1, (1.7 - width / height) / .7));

// Where a camera that is fixed in a car looks, once the body has leaned. The body rolls about its own length, and a lens
// that looks down on the dash does not lie along it: turned about its line of sight instead, it would let the cabin and
// the lamps on the bonnet swim across the picture with every roll. `yaw`, `pitch` and `tilt` are told in the car.
function replaySeatedAim(heading, yaw, pitch, tilt, roll, dive) {
  const m = replayLeanMatrix(roll, dive), turn = ([x, y, z]) => [0, 1, 2].map(k => m[k] * x + m[k + 3] * y + m[k + 6] * z);
  const lensAt = (yaw, pitch) => ({ ahead: [Math.cos(pitch) * Math.cos(yaw), -Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw)],
    up: [Math.sin(pitch) * Math.cos(yaw), Math.cos(pitch), Math.sin(pitch) * Math.sin(yaw)], right: [-Math.sin(yaw), 0, Math.cos(yaw)] });
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const still = lensAt(yaw, pitch), ahead = turn(still.ahead);
  const right = turn(still.right.map((value, k) => value * Math.cos(tilt) + still.up[k] * Math.sin(tilt)));
  const leaned = { yaw: Math.atan2(ahead[2], ahead[0]), pitch: -Math.asin(Math.max(-1, Math.min(1, ahead[1]))) }, level = lensAt(leaned.yaw, leaned.pitch);
  return { yaw: heading + leaned.yaw, pitch: leaned.pitch, tilt: Math.atan2(dot(right, level.up), dot(right, level.right)) };
}

// Where the driver's eyes are in the car that leans, and which way they look: as the head is turned, swayed and nodded at
// the moment, which `gaze` tells as replayCourseDriverAt does, and from there as far as the person has turned to `look`.
// `own` is the car, and `shake` the tremble of the road.
function replayEyesAim(mount, gaze, shake, own, look, width, height) {
  const part = replayCabinHeadPart(gaze), roll = (own.roll ?? 0) * replaySeatRoll, dive = own.pitch ?? 0;
  const [along, up, across] = replayCabinMoved(part, [mount.along, mount.up, mount.across]);
  // The head turns about the neck, and nobody looks further round than the neck and the eyes reach together.
  const glance = Math.max(-mount.reach - gaze.turn, Math.min(mount.reach - gaze.turn, look ? look.yaw : 0));
  const down = replayMountPitch(mount, width, height) + (look ? look.pitch : 0) + shake.nod;
  const ahead = replayCabinMoved(part, [Math.cos(down) * Math.cos(glance), -Math.sin(down), Math.cos(down) * Math.sin(glance)], 0);
  const right = replayCabinMoved(part, [-Math.sin(glance), 0, Math.cos(glance)], 0);
  // Told as a lens in the car is: how far round, how far down, and how far turned about its line of sight.
  const yaw = Math.atan2(ahead[2], ahead[0]), pitch = -Math.asin(Math.max(-1, Math.min(1, ahead[1])));
  const tilt = Math.atan2(right[0] * Math.sin(pitch) * Math.cos(yaw) + right[1] * Math.cos(pitch) + right[2] * Math.sin(pitch) * Math.sin(yaw),
    right[2] * Math.cos(yaw) - right[0] * Math.sin(yaw));
  return { seat: replayLeaned([along - dive * mount.surge, up + (mount.rise ?? 0) + shake.up, across], roll, dive),
    ...replaySeatedAim(own.heading, yaw, pitch, tilt + shake.tip, roll, dive) };
}

// `rise` is how much higher than in other cars the cabin stands.
function replayCameraAt(course, time, view, orbit, carScale, look, width, height, rise = 0) {
  const pose = replayPoseAt(course, time);
  if (view === 'tandem') {
    // The chaser's driver keeps the eyes on the car ahead, as far as the head turns.
    const rider = replayChaserAt(course, time, carScale);
    const { up, pitch, lens } = replayMounts.onboard;
    // A little behind the driver's seat, so the bonnet stays in the picture while the eyes follow the car ahead.
    const along = -.06 * carScale;
    const eyeX = rider.x + Math.cos(rider.heading) * along, eyeZ = rider.z + Math.sin(rider.heading) * along;
    const toward = mixReplayAngle(rider.heading, Math.atan2(pose.z - eyeZ, pose.x - eyeX), 1) - rider.heading;
    const glance = Math.max(-1.1, Math.min(1.1, toward * .85 + (look ? look.yaw : 0)));
    return { ...aimedReplayCamera(pose, eyeX, up * carScale, eyeZ, rider.heading + glance, pitch + (look ? look.pitch : 0),
      -(rider.roll ?? 0), lens * Math.max(width, height * 1.1)), rider };
  }
  const riderMount = replayChaserSeats[view];
  if (riderMount) {
    // The same cameras as on the car ahead, fixed to the one that chases it.
    const rider = replayChaserAt(course, time, carScale), mount = replayMountOf(riderMount, rise), heading = rider.heading;
    const seated = replayInCabin(riderMount);
    const head = seated ? replayMountShakeAt(time, at => replayChaserAt(course, at, carScale), carScale) : null;
    // The chaser's driver does what the driver ahead did at the same place.
    const eyes = riderMount === 'eyes' ? replayEyesAim(mount, replayCourseHeadAt(course, rider.at), head, rider, look, width, height) : null;
    // This camera sits in the body, and goes where it leans.
    const seat = [mount.along, mount.up + (mount.rise ?? 0) + (head?.up ?? 0), mount.across];
    const [seatAlong, seatUp, seatAcross] = eyes ? eyes.seat : seated ? replayLeaned(seat, (rider.roll ?? 0) * replaySeatRoll, rider.pitch) : seat;
    const along = seatAlong * carScale, aside = seatAcross * carScale;
    const eyeX = rider.x + Math.cos(heading) * along - Math.sin(heading) * aside;
    const eyeZ = rider.z + Math.sin(heading) * along + Math.cos(heading) * aside;
    const glance = look ? look.yaw : 0, reachable = mount.reach ?? Infinity;
    const turned = (mount.back ? Math.PI : mount.turn ?? 0) + Math.max(-reachable, Math.min(reachable, glance));
    const frameWidth = seated ? Math.min(width, height * 1.95) : width, down = replayMountPitch(mount, width, height) + (look ? look.pitch : 0);
    const aim = eyes ?? (head ? replaySeatedAim(heading, turned, down + head.nod, head.tip, (rider.roll ?? 0) * replaySeatRoll, rider.pitch ?? 0)
      : { yaw: heading + turned, pitch: down, tilt: -(rider.roll ?? 0) * (replayViewLean[riderMount] ?? 0) });
    return { ...aimedReplayCamera(pose, eyeX, seatUp * carScale, eyeZ, aim.yaw, aim.pitch, aim.tilt,
      mount.lens * Math.max(frameWidth, height * 1.1)), rider, riderMount };
  }
  if (view === 'placed') {
    const { eye: [x, y, z], yaw, pitch, tilt, lens } = orbit;
    return aimedReplayCamera(pose, x, y, z, yaw, pitch, tilt, lens * Math.max(width, height * 1.1));
  }
  const mount = replayMountOf(view, rise);
  const free = view === 'orbit';
  const follow = mount ? pose.heading : replayFollowAt(course, time);
  const earlier = mount ? pose : replayPoseAt(course, time - .15);
  const anchor = pose.gap || earlier.gap || Math.hypot(pose.x - earlier.x, pose.z - earlier.z) > 1.5 ? pose : earlier;
  // Trail the car along the viewing direction and drop back a little with speed.
  const head = replayInCabin(view) ? replayMountShakeAt(time, at => replayPoseAt(course, at), carScale) : null;
  const eyes = view === 'eyes' ? replayEyesAim(mount, replayCourseHeadAt(course, time), head, pose, look, width, height) : null;
  // The camera in the cockpit sits in the body, and goes where it leans.
  const seat = eyes ? eyes.seat : head ? replayLeaned([mount.along, mount.up + (mount.rise ?? 0) + head.up, mount.across], (pose.roll ?? 0) * replaySeatRoll, pose.pitch) : null;
  const offset = seat ? seat[0] * carScale : mount ? mount.along * carScale : -2.45 - Math.hypot(pose.x - anchor.x, pose.z - anchor.z);
  const aside = seat ? seat[2] * carScale : mount ? mount.across * carScale : 0;
  const orbitDistance = free ? 3.35 * Math.cos(orbit.pitch) : 0;
  const eyeX = free ? pose.x - Math.cos(orbit.yaw) * orbitDistance : pose.x + Math.cos(follow) * offset - Math.sin(follow) * aside;
  const eyeZ = free ? pose.z - Math.sin(orbit.yaw) * orbitDistance : pose.z + Math.sin(follow) * offset + Math.cos(follow) * aside;
  const ahead = mount?.back ? replayTrailAt(course, time) : mount?.trail ? mixReplayAngle(follow + mount.turn, replayTrailAt(course, time), mount.trail)
    : mount && mount.turn === undefined ? pose.gaze ?? follow : follow + (mount?.turn ?? 0);
  const glance = (mixReplayAngle(follow, ahead, 1) - follow) + (mount && look ? look.yaw : 0);
  const reachable = mount?.reach ?? Infinity;
  let yaw = free ? orbit.yaw : follow + Math.max(-reachable, Math.min(reachable, glance));
  // Preserve the bonnet framing on wide phones without affecting the chase or cutaway cameras.
  const driver = view === 'onboard' && look;
  const eyeHeight = free ? .17 + 3.35 * Math.sin(orbit.pitch)
    : seat ? seat[1] * carScale : mount ? (driver ? .325 : mount.up + (mount.rise ?? 0)) * carScale : 1.16;
  let tilt = -(pose.roll ?? 0) * (replayViewLean[view] ?? 0);
  let pitch = free ? orbit.pitch : mount ? replayMountPitch(mount, width, height) + (look ? look.pitch : 0) : .33;
  if (eyes) ({ yaw, pitch, tilt } = eyes);
  else if (head) ({ yaw, pitch, tilt } = replaySeatedAim(follow, yaw - follow, pitch + head.nod, head.tip, (pose.roll ?? 0) * replaySeatRoll, pose.pitch ?? 0));
  // A portrait video keeps a similar lens instead of shrinking the road into a strip.
  const frameWidth = driver || replayInCabin(view) ? Math.min(width, height * 1.95) : width;
  const focal = mount ? mount.lens * Math.max(frameWidth, height * 1.1) : width * .77;
  return aimedReplayCamera(pose, eyeX, eyeHeight, eyeZ, yaw, pitch, tilt, focal);
}

function aimedReplayCamera(pose, eyeX, eyeHeight, eyeZ, yaw, pitch, tilt, focal) {
  const forwardX = Math.cos(yaw), forwardZ = Math.sin(yaw);
  const tiltCos = Math.cos(tilt), tiltSin = Math.sin(tilt);
  const pitchCos = Math.cos(pitch), pitchSin = Math.sin(pitch);
  function camera(x, y, z) {
    const dx = x - eyeX, dz = z - eyeZ, dy = y - eyeHeight;
    const ahead = dx * forwardX + dz * forwardZ;
    const across = dz * forwardX - dx * forwardZ, up = dy * pitchCos + ahead * pitchSin;
    return [across * tiltCos + up * tiltSin, up * tiltCos - across * tiltSin, ahead * pitchCos - dy * pitchSin];
  }
  return { camera, pose, eyeX, eyeHeight, eyeZ, yaw, tilt, tiltCos, tiltSin, pitch, focal };
}

// From what a lens makes of three steps through the world, one along each axis, the way back: how far along each axis a
// step in the picture goes. For a lens that only turns the world those are the steps themselves. One on its way between
// two lenses also draws the world in a little, and is turned back in full.
function replayLensBack(x, y, z) {
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const rows = [cross(y, z), cross(z, x), cross(x, y)], size = x[0] * rows[0][0] + x[1] * rows[0][1] + x[2] * rows[0][2];
  return Math.abs(Math.abs(size) - 1) < 1e-6 ? [x, y, z] : rows.map(row => row.map(value => value / size));
}

// The floor averages the views at each of the `exposures`, in seconds around `time`, like an open shutter.
// `chased` adds the second car that follows the first. Otherwise it stands where it is `parked`.
// `raised` is how far up headlamps are that fold away into the bonnet, and `switching` what the driver's hand does at their switch.
// `flown` leaves the garage's drone out of the picture, because the view is the drone's.
function drawDriveReplay(ctx, course, time, view, { orbit, floor, carScale = 1, car = null, smoke = null, look = null, backdrop = null,
  shift = null, exposures = [0], lights = false, chased = false, parked = null, flown = false, meter = false, plain = false, dimmed = null, air = null,
  loadMeter = Boolean(meter), eye = null, shown = null, raised = 0, switching = null } = {}) {
  const { width, height } = ctx.canvas, rise = car?.cabinRise ?? 0;
  const near = .12, reach = 34;
  // `eye` is a lens on its way between two cameras: the picture is seen from there, whatever `view` the car is drawn as.
  const cameraAt = moment => shift ? replayShiftCamera(course, moment, width, height, shift, carScale)
    : replayCameraAt(course, moment, eye ? 'placed' : view, eye ?? orbit, carScale, look, width, height, rise);
  const { camera, pose, eyeX, eyeHeight, eyeZ, seen, yaw, tilt, tiltCos, tiltSin, pitch, focal, rider, riderMount } = cameraAt(time);
  // The mirror goes first, because it is drawn with the same tools as the picture it hangs in.
  const mirror = replayInCabin(view) || replayInCabin(riderMount) ? car?.mirror : null;
  if (mirror) drawDriveReplay(mirror, course, time, rider ? 'tandemMirror' : 'mirror', { floor, carScale, car, smoke, backdrop, lights, chased, parked, plain, dimmed, air, raised });
  // The car that chases: the one the view rides in, or a second car to watch from outside.
  const chaser = rider ?? (chased ? replayChaserAt(course, time, carScale) : parked ? { ...parked, at: course.points[0].t, still: true } : null);

  function drawPath(vertices, closed) {
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i < vertices.length; i++) {
      const point = vertices[i];
      const previous = vertices[i - 1] ?? (closed ? vertices.at(-1) : point);
      if (previous[2] < near && point[2] < near) continue;
      if (previous[2] < near || point[2] < near) {
        const weight = (near - previous[2]) / (point[2] - previous[2]);
        const x = width / 2 + (previous[0] + (point[0] - previous[0]) * weight) * focal / near;
        const y = height / 2 - (previous[1] + (point[1] - previous[1]) * weight) * focal / near;
        if (drawing) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        drawing = true;
      }
      if (point[2] >= near) {
        const x = width / 2 + point[0] * focal / point[2];
        const y = height / 2 - point[1] * focal / point[2];
        if (drawing) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        drawing = true;
      }
    }
    if (closed) ctx.closePath();
    return drawing;
  }

  function paintSurroundings(blurred) {
    const horizon = Math.max(0, Math.min(height, height / 2 - focal * Math.tan(pitch)));
    ctx.fillStyle = '#ede5d3';
    ctx.fillRect(0, 0, width, height);
    if (blurred) {
      // Wrap the strip once around the horizon so it slides past as the camera turns.
      const span = focal * 2 * Math.PI, rise = focal * Math.tan(pitch);
      const turn = ((yaw / (2 * Math.PI)) % 1 + 1) % 1;
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate(tilt);
      for (let x = -turn * span - span; x < width * 1.5; x += span) {
        ctx.drawImage(blurred.strip, x, -rise - height * 1.2, span + 1, height * 1.2 + 2);
      }
      // Settle the sky into the ground's color just above the horizon so the two meet without an edge.
      const settle = height * .16;
      const fade = ctx.createLinearGradient(0, -rise - settle, 0, -rise);
      fade.addColorStop(0, `rgba(${blurred.groundColor}, 0)`);
      fade.addColorStop(1, `rgb(${blurred.groundColor})`);
      ctx.fillStyle = fade;
      ctx.fillRect(-width * 2, -rise - settle, width * 4, settle + 2);
      ctx.restore();
    }
    ctx.fillStyle = blurred ? `rgb(${blurred.groundColor})` : '#d9cdb6';
    if (tilt) {
      const rise = focal * Math.tan(pitch), reachX = width * 2;
      const horizonAt = x => [width / 2 + x * tiltCos + rise * tiltSin, height / 2 - rise * tiltCos + x * tiltSin];
      ctx.beginPath();
      ctx.moveTo(...horizonAt(-reachX));
      ctx.lineTo(...horizonAt(reachX));
      ctx.lineTo(width * 3, height * 4);
      ctx.lineTo(-width * 3, height * 4);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(0, horizon, width, height - horizon);
    }
  }

  const carForwardX = Math.cos(pose.heading), carForwardZ = Math.sin(pose.heading);
  function carPoint([along, y, across]) {
    return camera(pose.x + (carForwardX * along - carForwardZ * across) * carScale, y * carScale,
      pose.z + (carForwardZ * along + carForwardX * across) * carScale);
  }
  // A place may lay the filmed course on its floor by itself, with the light of the lamps on it, which saves copies.
  // `arriving` is the way of a lens that comes down from the camera that filmed, which may have stood outside of the place.
  const moment = { time, lights, scale: carScale, arriving: seen && backdrop?.paintGround ? replayShiftPassage(course, time, width, height, carScale, shift.plan) : null, cars: chaser ? [pose, chaser] : [pose], laid: exposures.length === 1 ? floor?.image : null,
    beams: lights && car?.lamps ? { ...(raised ? car.lampsAt(raised) : car.lamps), point: carPoint } : null };
  const ground = backdrop?.paintGround?.(ctx, camera, focal, near, seen ?? [eyeX, eyeHeight, eyeZ], moment), garage = ground ? backdrop : null;
  if (!garage) paintSurroundings(backdrop?.strip ? backdrop : null);
  const textured = ground === 'laid' || floor?.paint(ctx, exposures.map(offset => offset ? cameraAt(time + offset).camera : camera), focal, near, reach);
  if (!textured) {
    const grid = 2;
    const gridX = Math.round(eyeX / grid) * grid, gridZ = Math.round(eyeZ / grid) * grid;
    ctx.strokeStyle = '#c1b49b';
    ctx.lineWidth = 1;
    for (let offset = -reach; offset <= reach; offset += grid) {
      const x = gridX + offset, z = gridZ + offset;
      if (drawPath([camera(x, 0, gridZ - reach), camera(x, 0, gridZ + reach)], false)) ctx.stroke();
      if (drawPath([camera(gridX - reach, 0, z), camera(gridX + reach, 0, z)], false)) ctx.stroke();
    }
  }

  const hidden = view === 'road' || view === 'rear' || view === 'mirror';
  // The dial is for the road ahead. Looking back, the picture is left clear.
  const dial = () => {
    if (view !== 'road' && riderMount !== 'road') return;
    // On the car that chases they read its own run.
    const at = rider ? chaser.at : time;
    const inset = meter === true || !meter ? 0 : meter, r = Math.min(width, height) * .2;
    if (meter) paintReplayMeter(ctx, rider ? replayDialAt(course, time, carScale, moment => replayChaserAt(course, moment, carScale)) : replayDialAt(course, time, carScale), inset);
    // Where the weight of the car is: in the left corner, clear of the buttons in the middle and of the dial.
    if (loadMeter) {
      const trail = [.24, .18, .12, .06].map(ago => replayLoadAt(course, at - ago));
      if (meter) paintReplayLoad(ctx, replayLoadAt(course, at), trail, r * 1.05 + inset, height - r * 1.12 - inset, r * .64);
      // Alone, it stands in the middle of the lower edge: a small picture may be cut at its sides to fit its frame.
      else paintReplayLoad(ctx, replayLoadAt(course, at), trail, width / 2, height - r * 1.3, r * .8);
    }
  };
  // Some places light themselves with the lamps of the cars, and by day no such light could be seen.
  if (lights && !garage?.ownBeams && ground !== 'laid') car?.paintBeams(ctx, carPoint, { focal, near, reach, hidden, raised });
  garage?.paintRoom(ctx, flown, shown);
  // The car on the stand that somebody looks at closely, in full: { car, design, paint, index, at, heading, turn, light },
  // and with `fade` how much of it is there yet.
  const paintShown = () => {
    const { at: [x, y, z], heading, car: own, design, paint, light = [1, 1, 1], fade = 1, raised = 0 } = shown, cos = Math.cos(heading), sin = Math.sin(heading);
    ctx.globalAlpha = fade;
    own.paint(ctx, ([along, up, across]) => camera(x + cos * along - sin * across, y + up, z + sin * along + cos * across), {
      focal, near, reach, heading, paint, steer: 0, distance: 0, open: false, hidden: false, roll: 0, pitch: 0, smoke: [], light, lit: false, raised,
      racing: design, place: [x, z], air: garage?.air });
    ctx.globalAlpha = 1;
  };
  const shownBeyond = shown && camera(...shown.at)[2] > camera(pose.x, 0, pose.z)[2];
  if (shownBeyond) paintShown();

  const breadthScale = replayBreadthScale(course);
  // The parked car has no smoke or beams. It is left out when it is outside the lens.
  function chaserSeen() {
    if (!chaser?.still) return Boolean(chaser);
    const [x,y,z] = camera(chaser.x, .2 * carScale, chaser.z);
    const sx = width/(2*focal), sy = height/(2*focal), r = 1.2 * carScale;
    return !(z+r < near || Math.abs(x) > z*sx+r*Math.hypot(1,sx) || Math.abs(y) > z*sy+r*Math.hypot(1,sy));
  }
  const second = chaserSeen(), chaserHidden = riderMount === 'road' || riderMount === 'rear' || riderMount === 'mirror';
  // The glow of the lamps and what they leave behind, for a car that is looked at. Seen from a seat in it, its own would only be in the way.
  const { dark = .5, wet = null } = air ?? garage?.air ?? replayOpenAir;
  // What is mirrored in the ground is seen at a place between the eye and what it shows, and has to be wet there.
  const mirrored = wet && eyeHeight > 0 ? (x, y, z) => { const share = eyeHeight / (eyeHeight + Math.max(0, y)); return wet(eyeX + (x - eyeX) * share, eyeZ + (z - eyeZ) * share); } : null;
  const glowOf = placeAt => {
    if (!lights || !car?.lamps) return null;
    const { x, z, heading } = placeAt(time), cos = Math.cos(heading), sin = Math.sin(heading);
    return { dark, mirrored: mirrored && (([along, y, across]) => mirrored(x + (cos * along - sin * across * breadthScale) * carScale, y * carScale, z + (sin * along + cos * across * breadthScale) * carScale)),
      streaks: replayStreaksOf(placeAt, time, { camera, from: course.points[0].t, scale: carScale, wide: breadthScale, lamps: car.lamps, dark, mirrored }) };
  };
  function paintChaser() {
    const cos = Math.cos(chaser.heading), sin = Math.sin(chaser.heading);
    return car?.paint(ctx, ([along, y, across]) => camera(chaser.x + (cos * along - sin * across * breadthScale) * carScale, y * carScale,
      chaser.z + (sin * along + cos * across * breadthScale) * carScale), {
      focal, near, reach, heading: chaser.heading, paint: replayChaserPaint, steer: chaser.still ? 0 : replaySteerAt(course, chaser.at),
      distance: (chaser.distance ?? 0) / carScale, open: Boolean(rider) && (!riderMount || replayInCabin(riderMount)), hidden: chaserHidden, roll: (chaser.roll ?? 0) * (replayInCabin(riderMount) ? replaySeatRoll : 1), pitch: chaser.pitch ?? 0,
      smoke: [], light: garage ? garage.lightAt(chaser.x, chaser.z) : [1, 1, 1], lit: lights && !rider && !chaser.still,
      place: [chaser.x / carScale, chaser.z / carScale], air: garage?.air, held: joined && chaserBeyond, onto: joined && !chaserBeyond,
      // The one that waits has its lights off, and its lamps folded away.
      raised: chaser.still ? 0 : raised,
      ...(rider || chaser.still ? null : glowOf(moment => replayChaserAt(course, moment, carScale))),
    });
  }
  // The farther car goes first, so that its smoke and glow lie under the nearer one. The car the view rides in is always nearest.
  const joined = second && !hidden && !chaserHidden;
  const chaserBeyond = second && !rider && camera(chaser.x, 0, chaser.z)[2] > camera(pose.x, 0, pose.z)[2];
  function interior() {
    if (!replayInCabin(view) && !replayInCabin(riderMount)) return;
    const own = view === 'eyes' || riderMount === 'eyes';
    // The driver's seat of the car that chases is the same cabin, around its own place and steering. Its dial reads its
    // own run: it closes up and drops back, so its speed is not the speed the car ahead had there.
    const ridden = rider ?? pose, at = rider ? chaser.at : time;
    const cos = Math.cos(ridden.heading), sin = Math.sin(ridden.heading);
    const point = ([ahead, up, aside]) => {
      const [along, y, across] = replayLeaned([ahead, up + rise, aside], (ridden.roll ?? 0) * replaySeatRoll, ridden.pitch);
      return camera(ridden.x + (cos * along - sin * across) * carScale, y * carScale, ridden.z + (sin * along + cos * across) * carScale);
    };
    const dial = rider ? replayDialAt(course, time, carScale, moment => replayChaserAt(course, moment, carScale)) : replayDialAt(course, time, carScale);
    if (!car?.paintCabin?.(ctx, point, { focal, scale: carScale, driver: replaySwitching(replayCourseDriverAt(course, at), switching ?? { flip: car.folds ? raised : Number(lights) }, car.folds ?? replayLightSwitch), dial,
      paint: rider ? replayChaserPaint : course.paint[4], light: garage ? garage.lightAt(ridden.x, ridden.z) : [1, 1, 1], air: air ?? garage?.air, sun: garage?.sunAt?.(ridden.x, ridden.z),
      place: [ridden.x / carScale, ridden.z / carScale], heading: ridden.heading, ...(own ? { own, near: replayMounts.eyes.near } : null) })) paintCockpit(ctx, point, focal, carScale, course, at, dial);
    // Nobody sees their own helmet, but everybody sees out of its opening.
    if (own) paintReplayVisor(ctx, width, height);
  }
  if (chaserBeyond) paintChaser();
  if (car?.paint(ctx, ([along, y, across]) => carPoint([along, y, across * breadthScale]), {
    focal, near, reach, heading: pose.heading, paint: course.paint[4], steer: replaySteerAt(course, time),
    distance: (pose.distance ?? 0) / carScale, open: view === 'onboard' || replayInCabin(view), hidden, roll: (pose.roll ?? 0) * (replayInCabin(view) ? replaySeatRoll : 1), pitch: pose.pitch ?? 0,
    smoke: smoke ? replaySmokeAt(smoke, time, camera, carScale, view === 'mirror' ? [.2, .3] : undefined) : [],
    light: garage ? garage.lightAt(pose.x, pose.z) : [1, 1, 1], lit: lights, plain, racing: course.paint.racing, dimmed,
    place: [pose.x / carScale, pose.z / carScale], air: air ?? garage?.air, held: joined && !chaserBeyond, onto: joined && chaserBeyond, raised,
    ...(replayMounts[view] ? null : glowOf(moment => replayPoseAt(course, moment))),
  })) {
    if (second && !chaserBeyond) paintChaser();
    // Whatever of the place stands nearer than a car is laid over it again. From inside a car nothing is.
    if (!rider && !hidden && view !== 'onboard' && !replayInCabin(view)) garage?.paintFront?.(ctx, chaser ? [pose, chaser] : [pose]);
    if (shown && !shownBeyond) paintShown();
    interior();
    dial();
    return;
  }

  if (hidden) return dial();

  // Without WebGL, draw a simple car from sorted flat faces.
  const faces = [];
  function addFace(color, corners) {
    const vertices = corners.map(carPoint);
    if (!vertices.some(point => point[2] >= near)) return;
    faces.push({ color, vertices, depth: vertices.reduce((sum, point) => sum + point[2], 0) / vertices.length });
  }
  function addBody(back, front, base, roof, halfWidth, upperBack, upperFront, upperWidth, colors) {
    const a = [back, base, -halfWidth], b = [front, base, -halfWidth];
    const c = [front, base, halfWidth], d = [back, base, halfWidth];
    const e = [upperBack, roof, -upperWidth], f = [upperFront, roof, -upperWidth];
    const g = [upperFront, roof, upperWidth], h = [upperBack, roof, upperWidth];
    addFace(colors[0], [a, b, f, e]);
    addFace(colors[1], [d, c, g, h]);
    addFace(colors[2], [a, d, h, e]);
    addFace(colors[3], [b, c, g, f]);
    addFace(colors[4], [e, f, g, h]);
  }
  const halfWidth = course.breadth / 2;
  for (const center of [-.31, .31]) {
    for (const side of [-1, 1]) {
      const outer = side * (halfWidth + .012);
      addFace('#252727', Array.from({ length: 10 }, (_, i) => {
        const angle = i * Math.PI / 5;
        return [center + Math.cos(angle) * .112, .113 + Math.sin(angle) * .112, outer];
      }));
    }
  }
  addBody(-.5, .5, .095, .265, halfWidth, -.46, .46, halfWidth * .95,
    course.paint);
  if (view !== 'onboard' && !replayInCabin(view)) {
    addBody(-.27, .24, .265, .401, halfWidth * .84, -.17, .10, halfWidth * .66,
      ['#293d3e', '#304746', '#384b4c', '#516c69', course.paint[4]]);
    for (const side of [-1, 1]) {
      const outer = halfWidth * .87 * side, inner = halfWidth * .44 * side;
      addFace('#e67a5e', [[-.495, .139, outer], [-.495, .139, inner], [-.482, .193, inner], [-.482, .193, outer]]);
    }
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const face of faces) {
    ctx.fillStyle = face.color;
    if (drawPath(face.vertices, true)) ctx.fill();
  }
  interior();
}

// How fast the car goes, in scale km/h, and how far it slides, in degrees.
// `poseAt` is the car that is read: the one that was filmed, unless another is given.
function replayDialAt(course, time, scale, poseAt = at => replayPoseAt(course, at)) {
  const before = poseAt(time-.05), after = poseAt(time+.05);
  const speed = before.gap || after.gap ? 0 : Math.hypot(after.x-before.x,after.z-before.z)/(.1*scale);
  const direction = Math.atan2(after.z-before.z,after.x-before.x);
  const slip = speed < .1 ? 0 : Math.abs(mixReplayAngle(direction,poseAt(time).heading,1)-direction)/replayRadians;
  // Use the measured length, independent of the cosmetic car size slider.
  return { slip, kmh: replayScaleKmh(speed * scale / (course.carScale || 1), course.lengthMm) };
}

// What the driver sees of the helmet: the dark rim of its opening around the picture, out of focus because it is right
// before the eyes. The brow and the chin bar leave more open in the middle than at the sides. It turns with the head,
// so it stands still in the picture. `soft` is how far the rim fades into the picture, as a share of the height.
const replayVisor = { top: .075, low: .93, side: .035, round: .2, bow: .05, soft: .036, shade: 'rgb(8, 9, 11)' };
function paintReplayVisorRim(ctx, width, height) {
  const { top: brow, low: chin, side: pad, round, bow, soft, shade } = replayVisor;
  const top = height * brow, low = height * chin, side = width * pad, r = Math.min(height * round, (width - side * 2) / 2);
  // Over a short brow, as that of a square picture, the bow is less: as deep as on a wide one it would stand up as a bump.
  const rise = Math.min(height * bow, (width - side * 2 - r * 2) * .06);
  const opening = () => {
    ctx.moveTo(side + r, top);
    ctx.quadraticCurveTo(width / 2, top - rise, width - side - r, top);
    ctx.quadraticCurveTo(width - side, top, width - side, top + r);
    ctx.lineTo(width - side, low - r);
    ctx.quadraticCurveTo(width - side, low, width - side - r, low);
    ctx.quadraticCurveTo(width / 2, low + rise, side + r, low);
    ctx.quadraticCurveTo(side, low, side, low - r);
    ctx.lineTo(side, top + r);
    ctx.quadraticCurveTo(side, top, side + r, top);
    ctx.closePath();
  };
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = shade;
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  opening();
  ctx.fill('evenodd');
  // Blurring a picture is not to be had everywhere: the edge is drawn again and again instead, wider and fainter.
  const lines = 6;
  ctx.globalAlpha = .2;
  ctx.beginPath();
  opening();
  for (let line = 1; line <= lines; line++) {
    ctx.lineWidth = height * soft * 2 * line / lines;
    ctx.stroke();
  }
  ctx.restore();
}

// The rim is drawn once for a picture of each size, and small: laid over each picture from there it costs little, and
// being stretched softens it more.
let replayVisorKept;
function paintReplayVisor(ctx, width, height) {
  const small = Math.min(1, 360 / Math.max(width, height)), wide = Math.max(1, Math.round(width * small)), tall = Math.max(1, Math.round(height * small));
  if (replayVisorKept?.wide !== wide || replayVisorKept.tall !== tall) {
    const sheet = globalThis.document?.createElement?.('canvas'), pen = sheet ? Object.assign(sheet, { width: wide, height: tall }).getContext?.('2d') : null;
    if (pen) paintReplayVisorRim(pen, wide, tall);
    replayVisorKept = { wide, tall, sheet: pen ? sheet : null };
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = true;
  // Where no second picture can be made, the rim is drawn straight onto this one.
  if (replayVisorKept.sheet) ctx.drawImage(replayVisorKept.sheet, 0, 0, width, height);
  else paintReplayVisorRim(ctx, width, height);
  ctx.restore();
}

// The broadcast as it is watched on the garage's monitor: the dark rim of a screen around the picture, rounded
// where the glass meets it, with a lamp that is on and the word that it is live.
function paintReplayScreenFrame(ctx, width, height) {
  const unit = Math.min(width, height), rim = unit * .034, round = unit * .05;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // The glass darkens toward its corners.
  const shade = ctx.createRadialGradient(width / 2, height / 2, unit * .45, width / 2, height / 2, Math.hypot(width, height) * .56);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,.42)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.roundRect(rim, rim, width - rim * 2, height - rim * 2, round);
  ctx.fillStyle = '#0d0f11';
  ctx.fill('evenodd');
  ctx.lineWidth = Math.max(1, unit * .003);
  ctx.strokeStyle = 'rgba(255,255,255,.16)';
  ctx.beginPath();
  ctx.roundRect(rim, rim, width - rim * 2, height - rim * 2, round);
  ctx.stroke();
  // Live, at the top of the glass.
  const size = unit * .034, left = rim + unit * .04, top = rim + unit * .05;
  ctx.fillStyle = '#e5352b';
  ctx.beginPath();
  ctx.arc(left, top, size * .32, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `700 ${size}px ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  ctx.fillText('LIVE', left + size * .7, top + size * .04);
  // The lamp on the rim.
  ctx.fillStyle = '#58d68d';
  ctx.beginPath();
  ctx.arc(width - rim * 2.2, height - rim * .5, rim * .13, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Where the weight of the car lies, seen from above with the nose up: a ball that runs to the side the car is pushed
// from, as a ball left on its floor would, and the four tyres, each brighter the more it carries. Braking sends the
// ball ahead, a bend sends it outward. The rim is a fifth of a g. `trail` is the push a little while before.
function paintReplayLoad(ctx, load, trail, cx, cy, r) {
  const full = .2, ink = '#f4f6f8', warm = '#ffd23c';
  const at = ({ aside, ahead }) => {
    const x = -aside / full, y = ahead / full, far = Math.hypot(x, y);
    return far > 1 ? [x / far * r, y / far * r] : [x * r, y * r];
  };
  ctx.save();
  ctx.translate(cx, cy);
  const shade = ctx.createRadialGradient(0, 0, r * .3, 0, 0, r * 1.45);
  shade.addColorStop(0, '#0000008a');
  shade.addColorStop(1, '#00000000');
  ctx.fillStyle = shade;
  ctx.fillRect(-r * 1.5, -r * 1.5, r * 3, r * 3);
  ctx.lineWidth = Math.max(1, r * .028);
  for (const [ring, color] of [[1, '#f4f6f8cc'], [.5, '#f4f6f855']]) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r * ring, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = '#f4f6f833';
  ctx.beginPath();
  ctx.moveTo(-r, 0); ctx.lineTo(r, 0);
  ctx.moveTo(0, -r); ctx.lineTo(0, r);
  ctx.stroke();
  // The car, and what each tyre carries: a quarter each at rest, more where the weight has gone.
  const long = r * .62, wide = r * .3, tyreLong = r * .2, tyreWide = r * .1;
  ctx.fillStyle = '#f4f6f822';
  ctx.strokeStyle = '#f4f6f877';
  ctx.beginPath();
  ctx.rect(-wide / 2, -long / 2, wide, long);
  ctx.fill();
  ctx.stroke();
  for (const [left, front] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const carried = Math.max(0, Math.min(1, .35 + (left * load.aside - front * load.ahead) / full * .65));
    ctx.fillStyle = `rgb(${Math.round(70 + 185 * carried)},${Math.round(76 + 134 * carried)},${Math.round(84 - 24 * carried)})`;
    ctx.fillRect(-left * (wide / 2 + tyreWide * .2) - (left > 0 ? tyreWide : 0), -front * long * .3 - tyreLong / 2, tyreWide, tyreLong);
  }
  trail.forEach((past, i) => {
    const [x, y] = at(past);
    ctx.fillStyle = `rgba(255,210,60,${.12 + i * .09})`;
    ctx.beginPath();
    ctx.arc(x, y, r * (.07 + i * .012), 0, Math.PI * 2);
    ctx.fill();
  });
  const [x, y] = at(load);
  ctx.fillStyle = warm;
  ctx.strokeStyle = '#1a1c20';
  ctx.lineWidth = Math.max(1, r * .03);
  ctx.beginPath();
  ctx.arc(x, y, r * .13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `italic 800 ${r * .3}px system-ui, sans-serif`;
  ctx.fillText(`${Math.hypot(load.aside, load.ahead).toFixed(2)} G`, 0, r * 1.3);
  ctx.restore();
}

// Where the view shows nothing of the car it rides in, an open dial in the corner stands for its dash, laid straight
// over the road: the needle is the angle of the slide, as the revs would be, and the speed is written under it.
function paintReplayMeter(ctx, { slip, kmh }, inset = 0) {
  const { width, height } = ctx.canvas, r = Math.min(width, height) * .2;
  const from = Math.PI * .62, sweep = Math.PI * 1.42, most = 100, red = 60;
  const at = degrees => from + sweep * Math.min(1, Math.max(0, degrees / most));
  const ink = '#f4f6f8', warm = '#ffd23c', hot = '#ff3b2a';
  ctx.save();
  // Seen on a screen, the dial keeps inside its rim.
  ctx.translate(width - r * 1.2 - inset, height - r * 1.24 - inset);
  // A soft shade keeps the marks readable over a pale floor.
  const shade = ctx.createRadialGradient(0, 0, r * .2, 0, 0, r * 1.35);
  shade.addColorStop(0, '#0000007a');
  shade.addColorStop(1, '#00000000');
  ctx.fillStyle = shade;
  ctx.fillRect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
  ctx.lineCap = 'butt';
  ctx.strokeStyle = hot;
  ctx.lineWidth = r * .16;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.02, at(red), from + sweep);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let mark = 0; mark <= most; mark += 5) {
    const angle = at(mark), cos = Math.cos(angle), sin = Math.sin(angle), long = mark % 10 === 0;
    ctx.strokeStyle = ink;
    ctx.lineWidth = r * (long ? .045 : .016);
    ctx.beginPath();
    ctx.moveTo(cos * r * (long ? .8 : .86), sin * r * (long ? .8 : .86));
    ctx.lineTo(cos * r * .94, sin * r * .94);
    ctx.stroke();
    if (long && mark % 20 === 0 || mark === most) {
      ctx.fillStyle = ink;
      ctx.font = `600 ${r * .14}px system-ui, sans-serif`;
      ctx.fillText(String(mark), cos * r * .66, sin * r * .66);
    }
  }
  const needle = at(slip);
  ctx.strokeStyle = slip >= red ? hot : ink;
  ctx.lineWidth = r * .03;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-Math.cos(needle) * r * .08, -Math.sin(needle) * r * .08);
  ctx.lineTo(Math.cos(needle) * r * .9, Math.sin(needle) * r * .9);
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = `italic 800 ${r * .2}px system-ui, sans-serif`;
  ctx.fillText('DRIFT', r * .5, r * .25);
  ctx.fillText('METER', r * .5, r * .45);
  // The dial is for the slip angle, so its number is the large one in the open corner. The speed rides above it.
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = slip >= red ? hot : warm;
  ctx.font = `italic 800 ${r * .26}px system-ui, sans-serif`;
  ctx.fillText('°', r * 1.08, r * .94);
  const unit = ctx.measureText('°').width;
  ctx.font = `italic 800 ${r * .46}px system-ui, sans-serif`;
  ctx.fillText(String(Math.round(slip)), r * 1.06 - unit, r * 1.1);
  ctx.fillStyle = ink;
  ctx.font = `italic 800 ${r * .18}px system-ui, sans-serif`;
  ctx.fillText(`${kmh.toFixed(0)} km/h`, r * 1.08, r * .71);
  ctx.restore();
}

// Interior coordinates share the car's forward, up and right axes. Clip each
// face before projection so the window frame passes the eye on a side glance.
function paintCockpit(ctx, carPoint, focal, scale, course, time, dial = replayDialAt(course, time, scale)) {
  const cx = ctx.canvas.width / 2, cy = ctx.canvas.height / 2, near = .012 * scale;
  const screen = ([x,y,z]) => [cx + focal*x/z, cy - focal*y/z];
  function face(color, points) {
    const vertices = points.map(carPoint);
    let last = vertices.at(-1);
    ctx.beginPath();
    for (const p of vertices) {
      if ((last[2] < near) !== (p[2] < near)) {
        const k = (near-last[2])/(p[2]-last[2]);
        ctx.lineTo(...screen([last[0]+k*(p[0]-last[0]), last[1]+k*(p[1]-last[1]), near]));
      }
      if (p[2] >= near) ctx.lineTo(...screen(p));
      last = p;
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.save();
  const black = '#101318', trim = '#30363d', amber = '#ffc25d';
  const band = (color, x,y,u,v,w=.215) => face(color,[[x,y,-w],[x,y,w],[u,v,w],[u,v,-w]]);
  // Metal and fabric in car coordinates. Widths taper with perspective.
  function bar(from,to,radius,colors,endRadius=radius) {
    const a=carPoint(from), b=carPoint(to);
    if (Math.max(a[2],b[2])<=near) return;
    for (const [v,w] of [[a,b],[b,a]]) {
      if (v[2]>=near) continue;
      const t=(near-v[2])/(w[2]-v[2]);
      v[0]+=(w[0]-v[0])*t;
      v[1]+=(w[1]-v[1])*t;
      v[2]=near;
    }
    const [x,y]=screen(a), [u,v]=screen(b);
    const len=Math.hypot(u-x,v-y)||1, nx=(v-y)/len, ny=(x-u)/len;
    const r=radius*focal*scale/a[2], s=endRadius*focal*scale/b[2];
    const grad=ctx.createLinearGradient(u-nx*s,v-ny*s,u+nx*s,v+ny*s);
    colors.forEach((color,i)=>grad.addColorStop(i/(colors.length-1),color));
    ctx.fillStyle=grad;
    ctx.beginPath();
    ctx.moveTo(x-nx*r,y-ny*r);
    ctx.lineTo(u-nx*s,v-ny*s);
    ctx.lineTo(u+nx*s,v+ny*s);
    ctx.lineTo(x+nx*r,y+ny*r);
    ctx.fill();
  }
  const ivory=['#464749','#999b99','#dfded7','#f7f7ee','#a8aaa8'];
  const chrome=['#11161b','#858b93','#f8ffff','#454c52','#0e1118','#999ea3'];
  const rubber=['#06080a','#21242a','#32353a','#111317','#07080c'];
  const red=['#450e14','#bd241e','#ff5037','#810e12'];
  // Through the glass the light outside is more than the picture holds, so it is lifted and a little washed out.
  const glare=ctx.createLinearGradient(0,0,0,cy*2);
  glare.addColorStop(0,'#fff1d652');
  glare.addColorStop(.5,'#e6efff24');
  glare.addColorStop(.8,'#e6efff00');
  ctx.globalCompositeOperation='screen';
  ctx.fillStyle=glare;
  ctx.fillRect(0,0,cx*2,cy*2);
  ctx.globalCompositeOperation='source-over';
  const shade=ctx.createLinearGradient(0,0,0,cy*2);
  shade.addColorStop(0,'#07152575');
  shade.addColorStop(.4,'#bfdafa0a');
  shade.addColorStop(1,'#00020b66');
  ctx.fillStyle=shade;
  ctx.fillRect(0,0,cx*2,cy*2);
  // The windscreen itself: the pale top of the dash mirrored along its foot, and two streaks of light across it.
  const glass=(rise,z)=>[.22-.16*rise,.217+.185*rise,z];
  face('#e9e6da12',[glass(0,-.19),glass(0,.19),glass(.26,.182),glass(.26,-.182)]);
  face('#ffffff0d',[glass(0,-.07),glass(0,-.035),glass(1,.03),glass(1,-.005)]);
  face('#ffffff09',[glass(0,-.02),glass(0,-.008),glass(1,.057),glass(1,.045)]);
  band(black,-.45,.402,.059,.402,.32);
  band('#152236c9',.057,.404,.096,.377);
  band('#e9562699',.096,.377,.102,.372);
  bar([.043,.399,-.186],[.043,.399,.186],.012,ivory);
  for (const sign of [-1,1]) {
    const side=(color,points)=>face(color,points.map(([x,y,z])=>[x,y,z*sign]));
    side('#111419',[[-.3,.41,.15],[.065,.41,.15],[.065,.385,.19],[-.3,.385,.19]]);
    side('#191d23',[[-.32,.226,.196],[.24,.226,.196],[.24,0,.196],[-.32,0,.196]]);
    side('#535861',[[-.32,.229,.211],[.24,.229,.211],[.24,.217,.19],[-.32,.217,.19]]);
    side('#07090d',[[-.32,.402,.16],[-.251,.402,.16],[-.251,.21,.2],[-.32,.21,.2]]);
    side('#111319',[[.052,.41,.17],[.073,.41,.158],[.23,.212,.196],[.181,.212,.211]]);
    const rail=(a,b,r,finish)=>bar([...a.slice(0,2),a[2]*sign],[...b.slice(0,2),b[2]*sign],r,finish);
    rail([-.25,.22,.193],[.2,.22,.193],.005,rubber);
    rail([-.26,.1,.174],[.14,.198,.174],.012,ivory);
    rail([.052,.404,.169],[.192,.204,.193],.012,ivory);
    rail([.046,.398,.177],[.066,.236,.187],.009,ivory);
    rail([.066,.236,.187],[.129,.162,.183],.009,ivory);
    rail([.05,.36,.18],[.053,.343,.181],.01,rubber);
  }
  // Flocked dash, brushed fascia and exposed footwells.
  band('#07090c',.107,.228,.107,.01);
  band('#181a21',.22,.217,.121,.241);
  band('#666a70',.121,.241,.107,.238);
  band('#373b42',.107,.238,.101,.226);
  band('#21242a',.101,.226,.101,.192);
  band('#08090b',.101,.192,.109,.18);
  band('#45484b',.101,.197,.101,.196);
  bar([.106,.151,-.21],[.106,.151,.21],.009,ivory);
  for(const side of [-1,1]) {
    const z=.086+side*.044;
    bar([-.12,.064,z],[.028,.112,z],.041,rubber,.034);
  }
  const axis = .086;
  const panel = (color,x,y,w,h) => face(color,[[x,y,axis-w],[x,y,axis+w],[x,y-h,axis+w],[x,y-h,axis-w]]);
  panel('#090a0c',.107,.261,.064,.065);
  panel('#51575d',.106,.258,.061,.06);
  panel('#17191f',.1055,.257,.06,.058);
  panel('#090f14',.105,.254,.057,.055);
  const { slip, kmh } = dial;
  const steering = replaySteerAt(course,time);

  // Instrument markings use a local tangent plane. Cull pods outside the window.
  function instrument(x,y,z,draw) {
    const o=carPoint([x,y,z]), r=carPoint([x,y,z+.012]), d=carPoint([x,y-.012,z]);
    if (Math.min(o[2],r[2],d[2]) < .045*scale) return;
    const [u,v]=screen(o), [a,b]=screen(r), [c,e]=screen(d);
    if (u < -cx || u > 3*cx || v < -cy || v > 3*cy) return;
    ctx.save();
    ctx.transform((a-u)/12,(b-v)/12,(c-u)/12,(e-v)/12,u,v);
    ctx.textAlign='center';
    draw();
    ctx.restore();
  }
  function disc(radius,color) {
    ctx.beginPath();
    ctx.arc(0,0,radius,0,Math.PI*2);
    ctx.fillStyle=color;
    ctx.fill();
  }
  instrument(.099,.218,-.133,()=>{
    ctx.transform(1,0,-.19,1,0,0);
    ctx.font='900 italic 16px sans-serif';
    ctx.fillStyle='#1faabf';
    ctx.fillText('DRIFT ECHO',-1,2);
    ctx.fillStyle='#f7f5ec';
    ctx.fillText('DRIFT ECHO',0,0);
    ctx.font='bold 5px monospace';
    ctx.fillText('D R I F T   •   W O R K S',0,9);
  });
  // Bare transmission tunnel, electrical cut-off and illuminated switches.
  face('#61656a',[[.1,.11,-.078],[.1,.11,.012],[-.13,.1,.012],[-.13,.1,-.078]]);
  for(const z of [-.072,.008]) bar([-.1,.103,z],[.1,.113,z],.003,chrome);
  instrument(.093,.155,-.037,()=>{
    ctx.fillStyle='#343940';ctx.fillRect(-42,-27,84,54);
    ctx.fillStyle='#0c1016';ctx.fillRect(-40,-25,80,50);
    for(let i=0;i<10;i++){
      ctx.save();
      ctx.translate(-29+(i%5)*14,Math.floor(i/5)*14);
      disc(5.6,'#343841');
      disc(4.3,['#4bdeef','#ff6043','#56c294','#ffd56c','#5a97e1'][i%5]);
      disc(3,'#101420');
      ctx.restore();
    }
    ctx.translate(-26,-14);
    disc(8,'#a8a6a2');disc(6,'#9f1713');disc(4,'#ff4835');
    ctx.fillStyle='#dcd7cc';ctx.font='bold 6px monospace';ctx.fillText('IGNITION',30,2);
  });
  for(let i=0;i<4;i++) {
    const wire=i%2?'#a33526':'#49535e';
    const mid=[.058,.121+i*.004,-.10-i*.006];
    bar([.09,.19,-.09+i*.006],mid,.0013,[wire,'#181516']);
    bar(mid,[-.02,.11,-.045-i*.006],.0013,[wire,'#181516']);
  }
  bar([.066,.071,-.16],[-.055,.071,-.16],.033,red);
  for (const x of [.035,-.021]) bar([x,.071,-.16],[x-.009,.071,-.16],.034,chrome);
  bar([-.018,.109,-.04],[.004,.19,-.04],.004,chrome);
  instrument(.004,.19,-.04,()=>{
    const g=ctx.createRadialGradient(-4,-7,1,0,0,13);
    g.addColorStop(0,'#fffce5');g.addColorStop(.35,'#ddbe7b');g.addColorStop(.75,'#3a2b18');g.addColorStop(1,'#958267');
    disc(12,g);
  });
  bar([.016,.109,-.009],[.045,.239,-.009],.0038,chrome);
  bar([.036,.198,-.009],[.046,.243,-.009],.005,rubber);
  bar([.045,.239,-.009],[.046,.244,-.009],.005,chrome);
  function gauge(z,label,value,max) {
    instrument(.098,.221,z,()=>{
      ctx.fillStyle='#111216';
      ctx.fillRect(-17,8,34,12);
      disc(18,'#101115');
      disc(16.5,'#676b73');
      disc(15.7,'#242830');
      disc(14.2,'#080a0d');
      ctx.save();
      ctx.rotate(-2.27);
      for(let i=0;i<=20;i++){
        ctx.fillStyle=i>=16?'#ff4732':'#f7eddf';
        ctx.fillRect(-.35,-13.5,.7,i%5?1.5:3);
        ctx.rotate(4.54/20);
      }
      ctx.restore();
      ctx.fillStyle='#ffdfbd';
      ctx.font='bold 4px monospace';
      ctx.fillText(label,0,9);
      ctx.save();
      ctx.rotate(4.54*(Math.min(1,value/max)-.5));
      ctx.fillStyle='#ff3925';
      ctx.fillRect(-.65,-12,1.3,16);
      ctx.restore();
      disc(2.3,'#646870');
      disc(1.6,'#13151a');
      ctx.fillStyle='#ffffff12';
      ctx.beginPath();
      ctx.arc(0,0,14,3.28,5.97);
      ctx.fill();
    });
  }
  gauge(-.061,'DRIFT',slip,90);
  gauge(-.021,'STEER',Math.abs(steering)/replayRadians,60);

  instrument(.104,.226,axis,()=>{
    ctx.fillStyle='#f5f9ff';
    ctx.font='italic bold 21px monospace';
    ctx.fillText(kmh.toFixed(0),-13,3);
    ctx.font='bold 6px monospace';
    ctx.fillStyle='#a8b6c3';
    ctx.fillText('km/h',19,3);
    ctx.fillStyle=amber;
    ctx.fillText(Math.round(slip)+'°',19,-5);
    for(let i=0;i<19;i++) {
      const color=i<9?'#46ffd1':i<14?amber:'#ff3c24';
      ctx.fillStyle=i*4>=slip ? '#242d35' : color;
      ctx.fillRect(-37+i*4,-19,3,4);
    }
    ctx.fillStyle='#ff4732';
    ctx.font='italic bold 5px sans-serif';
    ctx.fillText('DRIFT  /  ECHO',0,10);
    // The display is lit, and its light spills on the dark dash around it.
    const lit=ctx.createRadialGradient(0,0,4,0,0,58);
    lit.addColorStop(0,'#7fe9ff3d');
    lit.addColorStop(1,'#7fe9ff00');
    ctx.globalCompositeOperation='lighter';
    disc(58,lit);
  });
  // Turn the rim and its centre stripe with the estimated front axle angle.
  const steer = steering * replayRimRatio;
  function wheel(x,y,depth=0) {
    const u=x*Math.cos(steer)+y*Math.sin(steer), v=y*Math.cos(steer)-x*Math.sin(steer);
    return [.078+v*.25+depth,.21+v,axis+u];
  }
  function rim(color,r1,r2,start=-Math.PI,end=Math.PI,n=56) {
    const arc=(r,i)=>wheel(r*Math.sin(i),r*Math.cos(i));
    const points=[];
    for(let i=0;i<=n;i++) points.push(arc(r1,start+(end-start)*i/n));
    for(let i=n;i>=0;i--) points.push(arc(r2,start+(end-start)*i/n));
    face(color,points);
  }
  // Dished, drilled three-spoke wheel. Positive depth goes toward the dash.
  function hardware(angle,r,size,color,depth) {
    face(color,Array.from({length:10},(_,i)=>{
      const t=i*Math.PI/5;
      return wheel(r*Math.sin(angle)+size*Math.sin(t),r*Math.cos(angle)+size*Math.cos(t),depth);
    }));
  }
  for (const angle of [1.54,-1.54,Math.PI]) {
    const spoke=(r,t)=>wheel(r*Math.sin(angle+t),r*Math.cos(angle+t),(.068-r)*.26);
    face('#101115',[spoke(.014,-.78),spoke(.073,-.15),spoke(.073,.15),spoke(.014,.78)]);
    face('#4b5056',[spoke(.014,-.68),spoke(.07,-.117),spoke(.07,.117),spoke(.014,.68)]);
    face('#7b8187',[spoke(.014,-.68),spoke(.07,-.117),spoke(.07,-.103),spoke(.014,-.6)]);
    for(const r of [.031,.046,.059]) hardware(angle,r,.0045,'#111318',(.068-r)*.26);
  }
  rim('#08090b',.08,.062);
  rim('#202126',.0785,.064);
  rim('#35363a',.077,.069);
  rim('#434347',.075,.072);
  rim('#141519',.066,.064);
  for (let i=0;i<36;i++) {
    const a=i*Math.PI/18;
    rim('#925048',.067,.065,a,a+.061,2);
  }
  rim('#191a1c',.08,.062,-.086,.086,5);
  rim(amber,.08,.062,-.058,.058,5);
  rim('#ffe595',.076,.071,-.058,.058,5);
  hardware(0,0,.023,'#0e0f13',.013);
  hardware(0,0,.021,'#31353a',.012);
  hardware(0,0,.014,'#ba271e',.011);
  hardware(0,0,.012,'#111216',.01);
  for (const x of [-.006,-.001,.004]) {
    face('#f5d6ab',[[x-.002,-.003],[x+.001,-.003],[x+.004,.003],[x+.001,.003]].map(([u,v])=>wheel(u,v,.009)));
  }
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    hardware(a,.017,.0021,'#ababab',.011);
    hardware(a,.017,.0013,'#16191e',.01);
  }
  // The cabin falls into shadow below the sills, and the lens darkens toward its corners.
  const depth=ctx.createLinearGradient(0,cy*1.1,0,cy*2);
  depth.addColorStop(0,'#03050800');
  depth.addColorStop(1,'#03050894');
  ctx.fillStyle=depth;
  ctx.fillRect(0,cy*1.1,cx*2,cy*.9);
  const corners=ctx.createRadialGradient(cx,cy*.92,Math.min(cx,cy)*.75,cx,cy,Math.hypot(cx,cy));
  corners.addColorStop(0,'#00000000');
  corners.addColorStop(1,'#000000a6');
  ctx.fillStyle=corners;
  ctx.fillRect(0,0,cx*2,cy*2);
  ctx.restore();
}
