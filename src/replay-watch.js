// Cameras that stand apart from the car: a broadcast that cuts between them, the sofa, and a walk around the mat.
// Places are in car lengths, like the rest of the replay. A grown-up beside a 4.5 m car has eyes 1.55 m up.
const replayWalkerEye = .34;
const replayWalkSpeed = 2.6;

// Without a garage, pretend that the mat lies in a room of about the same size.
function replayRoomAround(course) {
  const xs = course.points.map(point => point.x), zs = course.points.map(point => point.z);
  const left = Math.min(...xs), right = Math.max(...xs), far = Math.min(...zs), close = Math.max(...zs);
  // The seat looks across the long side of the mat.
  const wide = right - left >= close - far;
  const seat = wide ? [(left + right) / 2, 5.2, close + 7] : [right + 7, 5.2, (far + close) / 2];
  // Step off the seat toward the mat, where a second car also waits for someone to take it out.
  const stand = wide ? [seat[0], seat[2] - 2.8] : [seat[0] - 2.8, seat[2]];
  const park = wide ? { x: seat[0] + 4, z: seat[2] - 3.6, heading: -Math.PI / 2 } : { x: seat[0] - 3.6, z: seat[2] + 4, heading: Math.PI };
  return { left: left - 11, right: right + 11, far: far - 11, close: close + 11, seat, stand, park,
    sofa: { x: stand[0], z: stand[1], at: [seat[0], 3.6, seat[2]] } };
}

// The things in the room that someone on foot can walk up to and use, nearest first, within `reach` car lengths.
function replayPlacesNear(room, x, z, reach) {
  return ['monitor', 'laptop', 'photos', 'drone', 'sofa', 'bench', 'display'].filter(name => room[name])
    .map(name => ({ name, ...room[name], distance: Math.hypot(room[name].x - x, room[name].z - z) }))
    .filter(({ distance }) => distance <= reach).sort((a, b) => a.distance - b.distance);
}

// How much of the picture a screen in the room takes, from 0 to 1. `glass` holds its corners from the upper left on, as it is
// read. From behind it, or with all of it outside the picture, there is nothing of it to see.
function replayGlassSeen(glass, camera, focal, width, height) {
  const clip = (corners, inside) => corners.flatMap((to, i) => {
    const from = corners.at(i - 1), a = inside(from), b = inside(to), cut = () => from.map((value, n) => value + (to[n] - value) * a / (a - b));
    return b >= 0 ? a < 0 ? [cut(), to] : [to] : a >= 0 ? [cut()] : [];
  });
  let seen = clip(glass.map(corner => camera(...corner)), ([, , ahead]) => ahead - .12);
  seen = seen.map(([across, up, ahead]) => [across * focal / ahead / width * 2, up * focal / ahead / height * 2]);
  for (const inside of [([x]) => 1 - x, ([x]) => 1 + x, ([, y]) => 1 - y, ([, y]) => 1 + y]) seen = clip(seen, inside);
  let turned = 0;
  seen.forEach(([x, y], i) => {
    const [px, py] = seen.at(i - 1);
    turned += x * py - px * y;
  });
  return Math.max(0, turned / 8);
}

// A drone hangs over the car and is turned around it. `chase` from 0 to 1 brings it down behind the car,
// to look along the way the car travels. `rise` from 0 to 1 is its take-off `from` where it stood on the floor:
// up first and then out to its place, with its eye on the car all the way. Run back to 0, it comes in and lands.
function replayDroneAt(course, time, room, { yaw, pitch, distance, chase, rise = 1, from = null }) {
  const subject = replaySubjectAt(course, time, .3, .3), flat = distance * Math.cos(pitch);
  const [x, z] = keepInReplayRoom(room, subject.x - Math.cos(yaw) * flat, subject.z - Math.sin(yaw) * flat);
  let flying = aimReplayCamera([x, .17 + distance * Math.sin(pitch), z], [subject.x, .17, subject.z], .78);
  if (chase > 0) {
    const pose = replayPoseAt(course, time), follow = replayFollowAt(course, time);
    const earlier = replayPoseAt(course, time - .15);
    const anchor = pose.gap || earlier.gap || Math.hypot(pose.x - earlier.x, pose.z - earlier.z) > 1.5 ? pose : earlier;
    const back = 2.45 + Math.hypot(pose.x - anchor.x, pose.z - anchor.z);
    const behind = { eye: [pose.x - Math.cos(follow) * back, 1.16, pose.z - Math.sin(follow) * back], yaw: follow, pitch: .33,
      tilt: -(pose.roll ?? 0) * .2, lens: .77 };
    const ease = chase * chase * (3 - 2 * chase), mix = (a, b) => a + (b - a) * ease;
    flying = { eye: flying.eye.map((value, i) => mix(value, behind.eye[i])), yaw: mixReplayAngle(flying.yaw, behind.yaw, ease),
      pitch: mix(flying.pitch, behind.pitch), tilt: behind.tilt * ease, lens: mix(flying.lens, behind.lens) };
  }
  if (!(rise < 1 && from)) return flying;
  // It leaves the floor gently, and is well up before it sets out.
  const smooth = t => t * t * (3 - 2 * t), up = smooth(Math.min(1, rise * 1.35)), out = smooth(Math.max(0, (rise - .2) / .8)), low = .3;
  return aimReplayCamera([from[0] + (flying.eye[0] - from[0]) * out, low + (flying.eye[1] - low) * up,
    from[2] + (flying.eye[2] - from[2]) * out], [subject.x, .17, subject.z], .78);
}

// The whole of a drive in one picture, with as much of the place around it as shows over it: from the near side, as far
// off as the place allows. `shape` is the height of the picture for its width.
function replayWholeAt(course, room, shape) {
  const xs = course.points.map(({ x }) => x), zs = course.points.map(({ z }) => z), middle = list => (Math.min(...list) + Math.max(...list)) / 2;
  const target = [middle(xs), 0, middle(zs)], span = Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...zs) - Math.min(...zs)) * 1.3, 2);
  const [x, z] = keepInReplayRoom(room, target[0] - span * .12, target[2] + span * .95);
  const view = aimReplayCamera([x, Math.hypot(x - target[0], z - target[2]) * .72, z], target, 1);
  const { camera } = aimedReplayCamera(null, ...view.eye, view.yaw, view.pitch, 0, 1);
  // The lens is as long as keeps the car inside the frame everywhere.
  const lens = Math.min(1.6, ...course.points.map(point => {
    const [across, up, deep] = camera(point.x, 0, point.z);
    return deep > .1 ? Math.min(.44 / Math.max(.001, Math.abs(across / deep)), .40 * shape / Math.max(.001, Math.abs(up / deep))) : 1.6;
  }));
  return { ...view, lens };
}

function keepInReplayRoom(room, x, z, margin = .7) {
  return [Math.max(room.left + margin, Math.min(room.right - margin, x)), Math.max(room.far + margin, Math.min(room.close - margin, z))];
}

// A cameraman follows the car smoothly rather than every twitch of the tracking.
function replaySubjectAt(course, time, before = .25, after = .25) {
  let x = 0, z = 0, total = 0;
  for (let i = 0; i <= 8; i++) {
    const pose = replayPoseAt(course, time - before + (before + after) * i / 8);
    const weight = 1 - Math.abs(i / 4 - 1) * .8;
    x += pose.x * weight;
    z += pose.z * weight;
    total += weight;
  }
  return { x: x / total, z: z / total };
}

function aimReplayCamera(eye, target, lens) {
  const dx = target[0] - eye[0], dz = target[2] - eye[2], flat = Math.hypot(dx, dz);
  return { eye, lens, yaw: Math.atan2(dz, dx), pitch: Math.atan2(eye[1] - target[1], Math.max(.001, flat)), tilt: 0 };
}

// Zoom in on a distant car so that it fills about `share` of the width, within what the lens can do.
function replayZoom(eye, subject, share, widest, longest) {
  return Math.max(widest, Math.min(longest, share * Math.hypot(subject.x - eye[0], eye[1], subject.z - eye[2])));
}

// Each shot places its camera from the course alone, so seeking always shows the same picture.
const replayShots = {
  // Through the windscreen, with no car in the picture: what the driver would see. The replay draws this one itself.
  road() {
    return { view: 'road' };
  },
  // Beside the road, where the car slides past.
  corner(course, time, { anchor, side }, room) {
    const [x, z] = keepInReplayRoom(room, anchor.x + anchor.across[0] * 1.7 * side, anchor.z + anchor.across[1] * 1.7 * side);
    const subject = replaySubjectAt(course, time), eye = [x, .42, z];
    return aimReplayCamera(eye, [subject.x, .16, subject.z], replayZoom(eye, subject, .26, .62, 1.7));
  },
  // A lens lying on the mat, close enough to feel the car go by.
  ground(course, time, { anchor, side }, room) {
    const [x, z] = keepInReplayRoom(room, anchor.x + anchor.across[0] * .78 * side, anchor.z + anchor.across[1] * .78 * side);
    const subject = replaySubjectAt(course, time, .12, .12), eye = [x, .13, z];
    return aimReplayCamera(eye, [subject.x, .17, subject.z], replayZoom(eye, subject, .24, .56, 1.3));
  },
  // Just ahead of the car and looking back at its headlights and smoke.
  lead(course, time, { progress, bearing }) {
    const subject = replaySubjectAt(course, time, .15, .15), heading = bearing(time) + .5 - progress * .9;
    const eye = [subject.x + Math.cos(heading) * 2.1, .40, subject.z + Math.sin(heading) * 2.1];
    return aimReplayCamera(eye, [subject.x, .20, subject.z], .70);
  },
  // Another car running alongside.
  side(course, time, { progress, side, bearing }) {
    const subject = replaySubjectAt(course, time, .15, .15), heading = bearing(time) + side * (1.9 - progress * .8);
    const eye = [subject.x + Math.cos(heading) * 1.9, .30, subject.z + Math.sin(heading) * 1.9];
    return aimReplayCamera(eye, [subject.x, .18, subject.z], .68);
  },
  // A crane that drops from above the garage to the mat.
  crane(course, time, { anchor, side, progress }, room) {
    const ease = progress * progress * (3 - 2 * progress);
    const away = 5.2 - 2.6 * ease;
    const [x, z] = keepInReplayRoom(room, anchor.x + anchor.across[0] * away * side, anchor.z + anchor.across[1] * away * side);
    const subject = replaySubjectAt(course, time, .3, .3), eye = [x, 5.6 - 4.7 * ease, z];
    return aimReplayCamera(eye, [subject.x, .15, subject.z], replayZoom(eye, subject, .16, .72, 1.4));
  },
  // Straight down, turning slowly, so the line and the angle of the slide read like a drawing.
  top(course, time, { anchor, progress }) {
    const subject = replaySubjectAt(course, time, .35, .35), yaw = anchor.heading + progress * .5;
    return { eye: [subject.x - Math.cos(yaw) * .7, 5.4, subject.z - Math.sin(yaw) * .7], lens: .80, yaw, pitch: 1.44, tilt: 0 };
  },
  // Round the sliding car, which no real cameraman could run.
  spin(course, time, { anchor, progress, side }) {
    const subject = replaySubjectAt(course, time, .15, .15), yaw = anchor.heading + 2.4 + side * progress * 3.6;
    const eye = [subject.x - Math.cos(yaw) * 2.2, .55 + .5 * progress, subject.z - Math.sin(yaw) * 2.2];
    return aimReplayCamera(eye, [subject.x, .18, subject.z], .72);
  },
};

// The direction of the whole drive, smoothed for cameras that run with the car.
// Join the turns once, from start to end: deciding left or right anew at each moment would flip the camera in a spin.
function createReplayBearing(course) {
  const step = .05, reach = 16, start = course.points[0].t;
  const count = Math.max(2, Math.ceil((course.points.at(-1).t - start) / step) + 1);
  const joined = [replayFollowAt(course, start)];
  for (let i = 1; i < count; i++) joined.push(mixReplayAngle(joined[i - 1], replayFollowAt(course, start + i * step), 1));
  const smooth = joined.map((_, i) => {
    let sum = 0, total = 0;
    for (let offset = -reach; offset <= reach; offset++) {
      const weight = reach + 1 - Math.abs(offset);
      sum += joined[Math.max(0, Math.min(count - 1, i + offset))] * weight;
      total += weight;
    }
    return sum / total;
  });
  return time => {
    const at = Math.max(0, Math.min(count - 1, (time - start) / step)), i = Math.min(count - 2, Math.floor(at));
    return smooth[i] + (smooth[i + 1] - smooth[i]) * (at - i);
  };
}

// Cut every few seconds. A camera that waits for the car stands where the car will be in the middle of its shot.
function planReplayShots(course) {
  const order = ['crane', 'lead', 'corner', 'road', 'spin', 'ground', 'side', 'top', 'road', 'corner', 'lead', 'ground'];
  const lengths = { crane: 4.5, lead: 3.5, corner: 3.5, road: 2.5, spin: 4, ground: 2.5, side: 3.5, top: 3.5 };
  const bearing = createReplayBearing(course);
  const shots = [], end = Math.max(course.duration, course.points.at(-1).t);
  for (let start = 0, i = 0; start < end; i++) {
    const kind = order[i % order.length];
    const rest = end - start - lengths[kind];
    // Stretch the last shot instead of flashing one more.
    const length = rest < 2 ? lengths[kind] + rest : lengths[kind];
    const middle = Math.max(course.points[0].t, Math.min(course.points.at(-1).t, start + length * .55));
    const pose = replayPoseAt(course, middle), heading = bearing(middle);
    const turn = bearing(middle + .4) - bearing(middle - .4);
    shots.push({ kind, start, length, bearing, side: turn > 0 ? -1 : 1,
      anchor: { x: pose.x, z: pose.z, heading, across: [-Math.sin(heading), Math.cos(heading)] } });
    // The stretched shot is the last, though its length may not add up to the end by a hair.
    start = rest < 2 ? end : start + length;
  }
  return shots;
}

// The picture is of `time`, taken by the camera that has the broadcast at `chosen`.
function replayBroadcastAt(course, shots, time, room, chosen = time) {
  const shot = shots.findLast(({ start }) => start <= chosen) ?? shots[0];
  const progress = Math.max(0, Math.min(1, (time - shot.start) / shot.length));
  return replayShots[shot.kind](course, time, { ...shot, progress }, room);
}

// From the sofa the whole mat is in reach of a glance. The head turns a little behind the car.
function replaySofaAt(course, time, room, look) {
  const subject = replaySubjectAt(course, time, .7, .1);
  const view = aimReplayCamera(room.seat, [subject.x, .1, subject.z], replayZoom(room.seat, subject, .095, .72, 1.4));
  // Keep the car just below the middle, so the garage still shows behind it.
  return { ...view, yaw: view.yaw + look.yaw, pitch: view.pitch - Math.atan(.045 / view.lens) + look.pitch };
}

// A person of the same scale as the car, so `carScale` shrinks both. `step` pushes ahead and sideways from -1 to 1.
// How close to the middle of a car a person on foot can come, in car lengths.
const replayWalkerClearance = .85;

// The cars in the room, each with the seat a person who walks into it is given.
// The second car chases the first, or else waits where it is `parked` for someone to take it out.
function replayCarsAt(course, time, carScale, chased, parked = null) {
  const cars = [['onboard', replayPoseAt(course, time)]];
  if (chased) cars.push(['tandem', replayChaserAt(course, time, carScale)]);
  else if (parked) cars.push(['tandem', parked]);
  return cars;
}

function createReplayWalker(course, room, time, carScale = 1) {
  const car = replaySubjectAt(course, time);
  // Start in front of the sofa, having just got up from it.
  const [x, z] = keepInReplayRoom(room, ...room.stand);
  const first = aimReplayCamera([x, replayWalkerEye * carScale, z], [car.x, .15 * carScale, car.z], .66);
  const walker = { x, z, size: carScale, yaw: first.yaw, pitch: first.pitch, tracking: true, steps: 0, stride: 0 };
  return {
    walker,
    turn(yaw, pitch) {
      walker.tracking = false;
      walker.yaw += yaw;
      walker.pitch = Math.max(-1.1, Math.min(1.1, walker.pitch + pitch));
    },
    // Where the person stands after climbing out: beside that car, facing the way it points.
    leave(pose, carScale = 1) {
      const beside = replayWalkerClearance * carScale * 1.35;
      [walker.x, walker.z] = keepInReplayRoom(room, pose.x + Math.sin(pose.heading) * beside, pose.z - Math.cos(pose.heading) * beside);
      Object.assign(walker, { size: carScale, yaw: pose.heading, pitch: 0, tracking: true, touched: null, stride: 0 });
    },
    step(elapsed, [ahead, aside], now, chased = false, parked = null) {
      const push = Math.min(1, Math.hypot(ahead, aside)), size = Math.hypot(ahead, aside) || 1;
      const forward = ahead / size * push, sideways = aside / size * push;
      const cos = Math.cos(walker.yaw), sin = Math.sin(walker.yaw), distance = replayWalkSpeed * elapsed;
      [walker.x, walker.z] = keepInReplayRoom(room, walker.x + (cos * forward - sin * sideways) * distance,
        walker.z + (sin * forward + cos * sideways) * distance);
      walker.steps += push * distance;
      walker.stride += (push - walker.stride) * (1 - Math.exp(-elapsed / .12));
      // Walking into a car is how to get in. A car that drives up to someone standing still only moves them aside.
      walker.touched = null;
      for (const [seat, pose] of push > .3 ? replayCarsAt(course, now, walker.size, chased, parked) : []) {
        const dx = pose.x - walker.x, dz = pose.z - walker.z;
        const toward = dx * (cos * forward - sin * sideways) + dz * (sin * forward + cos * sideways);
        if (toward > 0 && Math.hypot(dx, dz) < replayWalkerClearance * walker.size * 1.06) {
          walker.touched = seat;
          break;
        }
      }
      if (!walker.tracking) return;
      const subject = replaySubjectAt(course, now, .12, .12);
      const aim = aimReplayCamera([walker.x, replayWalkerEye * walker.size, walker.z], [subject.x, .15 * walker.size, subject.z], 1);
      const follow = 1 - Math.exp(-elapsed / .10);
      walker.yaw = mixReplayAngle(walker.yaw, aim.yaw, follow);
      walker.pitch += (Math.max(-.2, Math.min(.5, aim.pitch)) - walker.pitch) * follow;
    },
    // Step out of the way of a car, which would otherwise drive through the person.
    view(now, carScale = 1, chased = false, parked = null) {
      walker.size = carScale;
      for (const [, pose] of replayCarsAt(course, now, carScale, chased, parked)) {
        const dx = walker.x - pose.x, dz = walker.z - pose.z;
        const distance = Math.hypot(dx, dz), clearance = replayWalkerClearance * carScale;
        if (distance < clearance) {
          const away = distance > .001 ? [dx / distance, dz / distance] : [-Math.sin(pose.heading), Math.cos(pose.heading)];
          walker.x = pose.x + away[0] * clearance;
          walker.z = pose.z + away[1] * clearance;
        }
      }
      const bob = Math.abs(Math.sin(walker.steps * 4.4)) * .016 * walker.stride;
      return { eye: [walker.x, (replayWalkerEye + bob) * carScale, walker.z], lens: .66, yaw: walker.yaw, pitch: walker.pitch, tilt: 0 };
    },
  };
}
