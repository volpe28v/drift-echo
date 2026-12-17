const replayCutLength = 2;

// How much of two cuts drives over the same ground facing the same way, from 0 to 1.
function replayCutOverlap(a, b) {
  const near = (from, to) => from.filter(p => to.some(q =>
    Math.hypot(p.x - q.x, p.z - q.z) < 2 && Math.cos(p.heading - q.heading) > .5)).length / from.length;
  return Math.max(near(a.path, b.path), near(b.path, a.path));
}

// Pick the moments worth riding along: deep, fast slides, spread out over time and around the course
// so each cut stays a surprise.
function planReplayCuts(course) {
  const step = .1, spacing = 5;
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
    if (!usable || score <= 0) continue;
    candidates.push({ start, end: start + replayCutLength, score });
  }
  // Keep only the height of each slide, so avoiding a corner never means showing a slide's dull edge.
  const peaks = candidates.filter((cut, i) => candidates.every((other, j) =>
    Math.abs(other.start - cut.start) > 1 || (j < i ? other.score < cut.score : other.score <= cut.score)));
  for (const cut of peaks) {
    cut.path = Array.from({ length: 11 }, (_, i) => replayPoseAt(course, cut.start + replayCutLength * i / 10));
  }
  const limit = Math.min(3, Math.max(1, Math.floor(course.duration / 8)));
  // Another lap through the same corner only wins when the rest of the drive is far weaker.
  const worth = (cut, others) => others.reduce((value, other) =>
    value - .8 * replayCutOverlap(cut, other) * Math.min(cut.score, other.score), cut.score);
  const best = others => {
    let choice = null, value = -Infinity;
    for (const cut of peaks) {
      if (others.some(other => Math.abs(other.start - cut.start) < spacing)) continue;
      const next = worth(cut, others);
      if (next > value) [choice, value] = [cut, next];
    }
    return choice;
  };
  const cuts = [];
  while (cuts.length < limit) {
    const cut = best(cuts);
    if (!cut) break;
    cuts.push(cut);
  }
  // The first picks can block a better spread, so swap single cuts for as long as that helps.
  for (let i = 0, settled = 0; settled < cuts.length; i = (i + 1) % cuts.length) {
    const others = cuts.filter((_, index) => index !== i);
    const cut = best(others);
    if (worth(cut, others) > worth(cuts[i], others) + 1e-6) {
      cuts[i] = cut;
      settled = 0;
    } else settled++;
  }
  return cuts.map(({ start, end }) => ({ start, end })).sort((a, b) => a.start - b.start);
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

// Average over a quarter second so the number can be read while the car moves.
function replayDriftAngleAt(course, time) {
  let total = 0, count = 0;
  for (let offset = -.12; offset <= .121; offset += .04) {
    const { heading, travel, gap } = replayPoseAt(course, time + offset);
    if (gap || !Number.isFinite(travel)) continue;
    total += driftAngleDelta(toDegrees(heading), toDegrees(travel));
    count++;
  }
  return count ? Math.abs(total / count) : null;
}

function paintCutAngle(ctx, angle, x, middle, size) {
  if (angle === null) return;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fbf8ef';
  ctx.textAlign = 'left';
  ctx.font = `600 ${Math.round(size * .34)}px system-ui, sans-serif`;
  ctx.fillText('DRIFT', x, middle + size * .12);
  // Right-align the digits so the degree sign stays still while the number changes.
  ctx.textAlign = 'right';
  ctx.font = `700 ${Math.round(size)}px system-ui, sans-serif`;
  ctx.fillText(String(Math.round(angle)), x + size * 2.45, middle);
  ctx.textAlign = 'left';
  ctx.fillText('°', x + size * 2.48, middle);
}

// Dark bars mark the switch from the source video and leave the road clear of the number.
function paintFilmFrame(ctx, angle) {
  const { width, height } = ctx.canvas;
  const bar = Math.round(height * (width > height ? .128 : .09));
  ctx.save();
  ctx.fillStyle = '#0d0e0d';
  ctx.fillRect(0, 0, width, bar);
  ctx.fillRect(0, height - bar, width, bar);
  const size = bar * .56;
  paintCutAngle(ctx, angle, width / 2 - size * 1.45, height - bar / 2, size);
  ctx.restore();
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
      paintFilmFrame(ctx, replayDriftAngleAt(course, time));
      return true;
    },
    dispose() {
      floor.dispose();
      car?.dispose();
      scene.width = scene.height = backdrop.strip.width = backdrop.strip.height = 0;
    },
  };
}
