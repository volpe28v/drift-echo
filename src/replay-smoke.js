const replaySmokeStep = 1 / 30;

// Work out every puff in advance so a seek shows the same smoke as playback.
function createReplaySmoke(course, { amount, startAngle, dust }) {
  const { points } = course;
  const puffs = [];
  let density = 0, seed = 8233, nextHazeAt = 0;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  // White smoke comes off tires that slide: next to none on a shallow slide, all of it only on a deep one, and gone
  // soon after the tires grip again. Dust is thrown up by any wheel on earth, is thick sooner, and hangs on.
  const shape = dust ? { full: 48, fall: .42 } : { full: 70, fall: .22 };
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
    let target = moving ? smokeDensityFor(drift, speed, startAngle, dust, shape.full) : 0;
    // On a track of loose earth a car trails a cloud down the straights too, the faster the thicker. A slide adds to it.
    if (dust && moving) target = Math.max(target, Math.min(1, speed / 4) * .68 + target * .32);
    density = settleSmokeDensity(density, target, replaySmokeStep, shape.fall);
    if (!moving || density < .03) continue;
    // Thin white smoke comes in fewer puffs, not only in fainter ones: a shallow slide leaves wisps.
    if (!dust && random() > density / .35) continue;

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
        life: ((dust ? 1.35 : 1.25) + random() * .45) * (1 + (amount - 1) * .18),
        size: .09 + random() * .05,
        growth: ((dust ? .62 : .34) + random() * .16) * (1 + (amount - 1) * .24) * (.6 + .4 * density),
        rise: (dust ? .26 : .16) + random() * .12,
        alpha: Math.min(.9, (dust ? .70 : .72) * strength * amount * (.8 + random() * .2)),
        seed: random(), dust: dust ? 1 : 0,
      });
    }
    if (dust && t >= nextHazeAt) {
      nextHazeAt = t + .18;
      puffs.push({
        t, x: pose.x, z: pose.z, offsetX: -.30 * cos, offsetZ: -.30 * sin, vx: vx * .02, vz: vz * .02,
        life: 3.3 + random() * .5, size: .24, growth: 1.05 + random() * .25, rise: .30,
        alpha: Math.min(.26, strength * amount * .22), seed: random(), dust: .7,
      });
    }
  }
  return puffs;
}

function replaySmokeAt(puffs, time, camera, carScale, clear = [.35, 1.3]) {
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
    // Thin out clouds right in front of the lens so the chase view can still see the car: gone at the first distance of
    // `clear`, and whole that much beyond it as the second says.
    const lens = Math.max(0, Math.min(1, (z - clear[0]) / clear[1]));
    const alpha = puff.alpha * (1 - progress) ** 1.5 * Math.min(1, .25 + age / .12) * lens;
    if (alpha > .006) visible.push({ x, y, z, size, alpha, seed: puff.seed, dust: puff.dust });
  }
  return visible.sort((a, b) => b.z - a.z);
}
