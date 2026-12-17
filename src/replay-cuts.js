const replayCutLength = 2;

// How much of two cuts drives over the same ground facing the same way, from 0 to 1.
function replayCutOverlap(a, b) {
  const near = (from, to) => from.filter(p => to.some(q =>
    Math.hypot(p.x - q.x, p.z - q.z) < 1.25 && Math.cos(p.heading - q.heading) > .5)).length / from.length;
  return Math.max(near(a.path, b.path), near(b.path, a.path));
}

function replayMotionAt(course, time) {
  const before = replayPoseAt(course, time - .1), pose = replayPoseAt(course, time), after = replayPoseAt(course, time + .1);
  const vx = (after.x - before.x) / .2, vz = (after.z - before.z) / .2;
  return { pose, speed: Math.hypot(vx, vz), direction: Math.atan2(vz, vx),
    lost: before.gap || pose.gap || after.gap || pose.stopped };
}

// How much of the road in front of a camera at the car was filmed, from 0 to 1. The rest of the floor is blank.
function replayFloorInView(course, pose, yaw, background) {
  const { origin, carLength, projection } = course;
  const width = background.W / background.scale, height = background.H / background.scale;
  let filmed = 0, total = 0;
  for (const distance of [.8, 1.4, 2.5, 4.5]) {
    for (const side of [-.55, -.28, 0, .28, .55]) {
      const x = origin.x + (pose.x + Math.cos(yaw + side) * distance) * carLength;
      const y = origin.y + (pose.z + Math.sin(yaw + side) * distance) * carLength;
      const point = projection ? projection.toImage(x, y) : { x, y };
      if (point && point.x >= 0 && point.y >= 0 && point.x < width && point.y < height) filmed++;
      total++;
    }
  }
  return filmed / total;
}

// Pick the moments worth riding along: deep, fast slides, each from a different part of the course.
// A drive with one good corner gets fewer cuts instead of repeats or dull stretches.
function planReplayCuts(course, background = null) {
  const step = .1, spacing = 5, slowest = .45;
  const first = course.points[0].t, last = course.points.at(-1).t - 2 - replayCutLength;
  const speeds = [];
  for (let t = first; t <= course.points.at(-1).t; t += step) {
    const { speed, lost } = replayMotionAt(course, t);
    if (!lost && speed >= slowest) speeds.push(speed);
  }
  // Tracking that jumps to another spot looks like an impossible burst of speed.
  const fastest = 3 * speeds.sort((a, b) => a - b)[Math.floor(speeds.length / 2)];
  const candidates = [];
  for (let start = first + 3; start <= last; start += step) {
    let score = 0, usable = true;
    for (let t = start; t <= start + replayCutLength && usable; t += step) {
      const { pose, speed, direction, lost } = replayMotionAt(course, t);
      usable = !lost && !(speed > fastest) && (!background || replayFloorInView(course, pose, pose.gaze ?? pose.heading, background) >= .55);
      if (speed < slowest) continue;
      const drift = Math.abs(driftAngleDelta(toDegrees(pose.heading), toDegrees(direction)));
      score += Math.min(drift, 60) * Math.min(speed, 8) * step;
    }
    if (usable && score > 0) candidates.push({ start, end: start + replayCutLength, score });
  }
  // Keep only the height of each slide, so avoiding a corner never means showing a slide's dull edge.
  const peaks = candidates.filter((cut, i) => candidates.every((other, j) =>
    Math.abs(other.start - cut.start) > 1 || (j < i ? other.score < cut.score : other.score <= cut.score)))
    .sort((a, b) => b.score - a.score).filter((cut, _, [top]) => cut.score >= top.score / 4).slice(0, 100);
  for (const cut of peaks) {
    cut.path = Array.from({ length: 11 }, (_, i) => replayPoseAt(course, cut.start + replayCutLength * i / 10));
  }
  const apart = peaks.map(a => peaks.map(b =>
    Math.abs(a.start - b.start) >= spacing && replayCutOverlap(a, b) <= .5));
  const limit = Math.min(3, Math.max(1, Math.floor(course.duration / 8)));
  let cuts = [], best = 0;
  function choose(from, chosen, score) {
    if (score > best) [cuts, best] = [chosen, score];
    if (chosen.length === limit) return;
    for (let i = from; i < peaks.length; i++) {
      if (chosen.every(other => apart[other][i])) choose(i + 1, [...chosen, i], score + peaks[i].score);
    }
  }
  choose(0, [], 0);
  return cuts.map(i => ({ start: peaks[i].start, end: peaks[i].end })).sort((a, b) => a.start - b.start);
}

// Turn one cut round to watch the smoke hang over the road just driven: the smokiest one with filmed road
// behind it. The first cut always faces forward, so the trick is understood before it is varied.
function chooseRearCut(course, background, cuts, puffs) {
  let rear = null, thickest = 0;
  for (const cut of cuts.slice(1)) {
    let filmed = true;
    for (let t = cut.start; t <= cut.end && filmed; t += .1) {
      filmed = replayFloorInView(course, replayPoseAt(course, t), replayTrailAt(course, t), background) >= .55;
    }
    const thickness = puffs.reduce((sum, puff) => sum + (puff.t > cut.start - 1 && puff.t < cut.end ? puff.alpha : 0), 0);
    if (filmed && thickness > thickest) [rear, thickest] = [cut, thickness];
  }
  return rear;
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
  const cuts = course && background ? planReplayCuts(course, background) : [];
  const floor = cuts.length ? createReplayFloor(course, background) : null;
  if (!floor) return null;
  const car = createReplayCar(replayCarModel);
  const puffs = smoke && car ? createReplaySmoke(course, smoke) : null;
  const rear = puffs ? chooseRearCut(course, background, cuts, puffs) : null;
  const backdrop = createReplayBackdrop(background);
  const scene = document.createElement('canvas');
  const sceneContext = scene.getContext('2d');
  return {
    cuts,
    paint(ctx, time) {
      const cut = cuts.find(({ start, end }) => time >= start && time < end);
      if (!cut) return false;
      const { width, height } = ctx.canvas;
      if (scene.width !== width || scene.height !== height) {
        scene.width = width;
        scene.height = height;
      }
      // Average a few instants within the exposure so the passing road blurs like a real camera.
      const exposures = 5;
      ctx.save();
      for (let i = 0; i < exposures; i++) {
        drawDriveReplay(sceneContext, course, time + (i / (exposures - 1) - .5) / 50, cut === rear ? 'rear' : 'road', undefined, floor,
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
