const replayCutLength = 2;

// Pick the moments worth riding along: deep, fast slides, spread out so each cut stays a surprise.
function planReplayCuts(course) {
  const step = .1, spacing = 6;
  const last = course.points.at(-1).t - 2 - replayCutLength;
  const candidates = [];
  for (let start = course.points[0].t + 3; start <= last; start += step) {
    let score = 0, usable = true;
    for (let t = start; t <= start + replayCutLength && usable; t += step) {
      const before = replayPoseAt(course, t - .1), pose = replayPoseAt(course, t), after = replayPoseAt(course, t + .1);
      usable = !before.gap && !pose.gap && !after.gap && !pose.stopped;
      const vx = (after.x - before.x) / .2, vz = (after.z - before.z) / .2;
      const speed = Math.hypot(vx, vz);
      if (speed < .45) continue;
      const drift = Math.abs(driftAngleDelta(toDegrees(pose.heading), toDegrees(Math.atan2(vz, vx))));
      score += Math.min(drift, 60) * Math.min(speed, 8) * step;
    }
    if (usable && score > 0) candidates.push({ start, end: start + replayCutLength, score });
  }
  const limit = Math.min(3, Math.max(1, Math.floor(course.duration / 8)));
  const cuts = [];
  for (const cut of candidates.sort((a, b) => b.score - a.score)) {
    if (cuts.length === limit) break;
    if (cuts.every(chosen => Math.abs(chosen.start - cut.start) >= spacing)) cuts.push(cut);
  }
  return cuts.sort((a, b) => a.start - b.start);
}

// Surround the floor with an out-of-focus strip in the video's own colors. Mirroring it hides the seam.
function createReplayBackdrop(background) {
  const photo = document.createElement('canvas');
  photo.width = background.W;
  photo.height = background.H;
  const photoContext = photo.getContext('2d');
  const image = photoContext.createImageData(background.W, background.H);
  image.data.set(background.p);
  photoContext.putImageData(image, 0, 0);
  const strip = document.createElement('canvas');
  strip.width = 32;
  strip.height = 8;
  const ctx = strip.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, 0, 0, 16, 8);
  ctx.translate(32, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(photo, 0, 0, 16, 8);
  photo.width = photo.height = 0;

  const total = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < background.p.length; i += 64) {
    for (let channel = 0; channel < 3; channel++) total[channel] += background.p[i + channel];
    count++;
  }
  return { strip, ground: `rgb(${total.map(value => Math.round(value / count * .8)).join(', ')})` };
}

// Replace short stretches of the finished video with the car-free onboard view at the same moment.
function createReplayCutaway(course, background, { carScale = 1, smoke = null } = {}) {
  const cuts = course && background ? planReplayCuts(course) : [];
  const floor = cuts.length ? createReplayFloor(course, background) : null;
  if (!floor) return null;
  const car = createReplayCar(replayCarModel);
  const puffs = smoke && car ? createReplaySmoke(course, smoke) : null;
  const backdrop = createReplayBackdrop(background);
  const scene = document.createElement('canvas');
  const sceneContext = scene.getContext('2d');
  return {
    cuts,
    paint(ctx, time) {
      if (!cuts.some(cut => time >= cut.start && time < cut.end)) return false;
      const { width, height } = ctx.canvas;
      if (scene.width !== width || scene.height !== height) {
        scene.width = width;
        scene.height = height;
      }
      // Average a few instants within the exposure so the passing road blurs like a real camera.
      const exposures = 5;
      ctx.save();
      for (let i = 0; i < exposures; i++) {
        drawDriveReplay(sceneContext, course, time + (i / (exposures - 1) - .5) / 50, 'road', undefined, floor,
          carScale, car, puffs, null, backdrop);
        ctx.globalAlpha = 1 / (i + 1);
        ctx.drawImage(scene, 0, 0);
      }
      ctx.restore();
      return true;
    },
    dispose() {
      floor.dispose();
      car?.dispose();
      scene.width = scene.height = backdrop.strip.width = backdrop.strip.height = 0;
    },
  };
}
