const replaySmokeStep = 1 / 30;

// Work out every puff in advance so a seek shows the same smoke as playback.
function createReplaySmoke(course, { amount, startAngle, dust }) {
  const { points } = course;
  const puffs = [];
  let density = 0, seed = 8233, nextHazeAt = 0;
  // The longest slide that is kept up heats its tyres: the smoke of it grows thicker and hangs longer as it lasts,
  // most after some three seconds. Only that one, so that it stands out of the drive.
  const [hold] = dust ? [] : findDriveMoments(course).holds;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const end = points.at(-1).t;
  const steps = Math.floor((end - points[0].t) / replaySmokeStep);
  for (let i = 1; i < steps; i++) {
    const t = points[0].t + i * replaySmokeStep;
    const pose = replayPoseAt(course, t), before = replayPoseAt(course, t - .08), after = replayPoseAt(course, t + .08);
    const tracked = !pose.gap && !before.gap && !after.gap;
    const vx = (after.x - before.x) / .16, vz = (after.z - before.z) / .16;
    const speed = Math.hypot(vx, vz);
    const moving = tracked && speed > .45;
    const travel = Math.atan2(vz, vx);
    const drift = moving ? Math.abs(mixReplayAngle(travel, pose.heading, 1) - travel) / replayRadians : 0;
    const built = hold && t <= hold.to ? Math.min(1, Math.max(0, t - hold.from - .5) / 2.4) : 0;
    density = settleSmokeDensity(density, moving ? smokeDensityFor(drift, speed, startAngle, dust) : 0, replaySmokeStep);
    if (!moving || density < .03) continue;

    const cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
    const strength = Math.min(1, density / .2) * (.45 + .55 * density);
    for (const side of [-1, 1]) {
      const spread = (.10 + random() * .16) * side;
      // The spinning tires throw smoke back along the body, and the passing car drags a little of it along.
      const back = dust ? .55 : .38;
      puffs.push({
        t, x: pose.x, z: pose.z,
        offsetX: -.34 * cos - .18 * side * sin, offsetZ: -.34 * sin + .18 * side * cos,
        vx: vx * .10 - back * cos - spread * sin, vz: vz * .10 - back * sin + spread * cos,
        life: ((dust ? .85 : 1.25) + random() * .45) * (1 + (amount - 1) * .18) * (1 + .4 * built),
        size: .09 + random() * .05,
        growth: ((dust ? .40 : .34) + random() * .16) * (1 + (amount - 1) * .24) * (.6 + .4 * density) * (1 + .3 * built),
        rise: (dust ? .10 : .16) + random() * .12,
        alpha: Math.min(.9, (dust ? .48 : .72) * strength * amount * (.8 + random() * .2) * (1 + .45 * built)),
        seed: random(), dust: dust ? 1 : 0,
      });
    }
    if (dust && t >= nextHazeAt) {
      nextHazeAt = t + .18;
      puffs.push({
        t, x: pose.x, z: pose.z, offsetX: -.30 * cos, offsetZ: -.30 * sin, vx: vx * .02, vz: vz * .02,
        life: 2.75 + random() * .5, size: .20, growth: .75 + random() * .2, rise: .22,
        alpha: Math.min(.16, strength * amount * .13), seed: random(), dust: .7,
      });
    }
  }
  return puffs;
}

function replaySmokeAt(puffs, time, camera, carScale) {
  const visible = [];
  for (const puff of puffs) {
    const age = time - puff.t;
    if (age < 0) break;
    if (age >= puff.life) continue;
    const progress = age / puff.life;
    const size = (puff.size + puff.growth * (1 - (1 - progress) ** 2)) * carScale;
    // Air drag slows the initial throw.
    const drift = .5 * (1 - Math.exp(-age / .5));
    const [x, y, z] = camera(puff.x + (puff.offsetX + puff.vx * drift) * carScale,
      size * .55 + puff.rise * progress * carScale, puff.z + (puff.offsetZ + puff.vz * drift) * carScale);
    // Thin out clouds right in front of the lens so the chase view can still see the car.
    const lens = Math.max(0, Math.min(1, (z - .35) / 1.3));
    const alpha = puff.alpha * (1 - progress) ** 1.5 * Math.min(1, .25 + age / .12) * lens;
    if (alpha > .006) visible.push({ x, y, z, size, alpha, seed: puff.seed, dust: puff.dust });
  }
  return visible.sort((a, b) => b.z - a.z);
}
