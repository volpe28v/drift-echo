const replayCutLength = 4;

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
function planReplayCuts(course, background = null, length = replayCutLength) {
  const step = .1, spacing = length + 3, slowest = .45;
  const first = course.points[0].t, last = course.points.at(-1).t - 2 - length;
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
    for (let t = start; t <= start + length && usable; t += step) {
      const { pose, speed, direction, lost } = replayMotionAt(course, t);
      usable = !lost && !(speed > fastest) && (!background || replayFloorInView(course, pose, pose.gaze ?? pose.heading, background) >= .55);
      if (speed < slowest) continue;
      const drift = Math.abs(driftAngleDelta(toDegrees(pose.heading), toDegrees(direction)));
      score += Math.min(drift, 60) * Math.min(speed, 8) * step;
    }
    if (usable && score > 0) candidates.push({ start, end: start + length, score });
  }
  // Keep only the height of each slide, so avoiding a corner never means showing a slide's dull edge.
  const peaks = candidates.filter((cut, i) => candidates.every((other, j) =>
    Math.abs(other.start - cut.start) > 1 || (j < i ? other.score < cut.score : other.score <= cut.score)))
    .sort((a, b) => b.score - a.score).filter((cut, _, [top]) => cut.score >= top.score / 4).slice(0, 100);
  for (const cut of peaks) {
    cut.path = Array.from({ length: 11 }, (_, i) => replayPoseAt(course, cut.start + length * i / 10));
  }
  const apart = peaks.map(a => peaks.map(b =>
    Math.abs(a.start - b.start) >= spacing && replayCutOverlap(a, b) <= .5));
  const limit = Math.min(3, Math.max(1, Math.floor(course.duration / (4 * length))));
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
// They close in as `amount` goes from 0 to 1.
function paintFilmFrame(ctx, angle, amount = 1) {
  const { width, height } = ctx.canvas;
  const bar = Math.round(height * (width > height ? .128 : .09) * amount);
  if (!bar) return;
  ctx.save();
  ctx.fillStyle = '#0d0e0d';
  ctx.fillRect(0, 0, width, bar);
  ctx.fillRect(0, height - bar, width, bar);
  const size = bar * .56;
  paintCutAngle(ctx, angle, width / 2 - size * 1.45, height - bar / 2, size);
  ctx.restore();
}

// The small picture in a corner has the shape of the video, so the two can change places.
function replayWipeBox(width, height, corner = 'bottom-right') {
  const inset = Math.max(6, Math.round(Math.min(width, height) * .027));
  const w = Math.round(width * .3), h = Math.round(height * .3);
  return { x: corner.endsWith('left') ? inset : width - inset - w, y: corner.startsWith('top') ? inset : height - inset - h, w, h };
}

// Seconds the view from the car takes to grow from its corner to the whole frame.
const replayWipeSwap = .3;

function mixReplayWipeBox(from, to, weight) {
  const mix = key => from[key] + (to[key] - from[key]) * weight;
  return { x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h') };
}

// The corner the car in the video visits least. The top right is left for the name of the effect.
function chooseWipeCorner(course, background) {
  const { origin, carLength, projection } = course;
  const width = background.W / background.scale, height = background.H / background.scale;
  let chosen = 'bottom-right', fewest = Infinity;
  for (const corner of ['bottom-right', 'bottom-left', 'top-left']) {
    const box = replayWipeBox(width, height, corner);
    let visits = 0;
    for (const { x, z } of course.points) {
      const flat = { x: origin.x + x * carLength, y: origin.y + z * carLength };
      const point = projection ? projection.toImage(flat.x, flat.y) : flat;
      if (point && point.x > box.x - carLength && point.x < box.x + box.w + carLength
        && point.y > box.y - carLength && point.y < box.y + box.h + carLength) visits++;
    }
    if (visits < fewest) [chosen, fewest] = [corner, visits];
  }
  return chosen;
}

// The car-free onboard view of a drive at any of its moments, for whoever reads the drive beside its video. Draws on
// the canvas it is given, at the size of that canvas. Null without a course or a background.
function createReplaySeat(course, background, { carScale = 1, smoke = null } = {}) {
  const floor = course && background ? createReplayFloor(course, background) : null;
  if (!floor) return null;
  const car = createReplayCar(replayCarModel);
  const puffs = smoke && car ? createReplaySmoke(course, smoke) : null;
  const backdrop = createReplayBackdrop(background);
  return {
    course,
    draw(context, time) {
      drawDriveReplay(context, course, time, 'road', { floor, backdrop, car, smoke: puffs, carScale, exposures: [0], meter: false });
    },
    dispose() {
      floor.dispose();
      car?.dispose();
      backdrop.strip.width = backdrop.strip.height = 0;
    },
  };
}

// Replace short stretches of the finished video with the car-free onboard view at the same moment.
// With `wipe`, the same view stays in a corner for the rest of the drive, and the video takes the corner during a cut.
function createReplayCutaway(course, background, { carScale = 1, smoke = null, cuts: planned = true, wipe: cornered = false } = {}) {
  const cuts = planned && course && background ? planReplayCuts(course, background) : [];
  const floor = course && background && (cuts.length || cornered) ? createReplayFloor(course, background) : null;
  if (!floor) return null;
  const wipe = cornered ? chooseWipeCorner(course, background) : null;
  const car = createReplayCar(replayCarModel);
  const puffs = smoke && car ? createReplaySmoke(course, smoke) : null;
  const rear = puffs ? chooseRearCut(course, background, cuts, puffs) : null;
  const backdrop = createReplayBackdrop(background);
  const scene = document.createElement('canvas');
  const sceneContext = scene.getContext('2d');
  const inset = wipe ? document.createElement('canvas') : null;
  const insetContext = inset?.getContext('2d');
  // The smaller of the two pictures wears an edge, so it reads as a picture laid over the other.
  function paintPicture(ctx, box, paint) {
    const { width, height } = ctx.canvas;
    const framed = box.w < width;
    const edge = Math.max(2, Math.round(Math.min(width, height) * .004));
    ctx.save();
    if (framed) {
      ctx.fillStyle = 'rgba(13, 14, 13, .45)';
      ctx.fillRect(box.x - edge * 2, box.y - edge * 2, box.w + edge * 4, box.h + edge * 4);
    }
    ctx.save();
    paint(box);
    ctx.restore();
    if (framed) {
      ctx.strokeStyle = '#fbf8ef';
      ctx.lineWidth = edge;
      ctx.strokeRect(box.x - edge / 2, box.y - edge / 2, box.w + edge, box.h + edge);
    }
    ctx.restore();
  }
  function drawView(target, context, w, h, time, view, exposures) {
    if (target.width !== w || target.height !== h) {
      target.width = w;
      target.height = h;
    }
    drawDriveReplay(context, course, time, view, { floor, backdrop, car, smoke: puffs, carScale, exposures });
  }
  return {
    cuts,
    // With the view in the corner, `paintVideo(ctx, whole)` paints the video over a canvas for the cut to trade places
    // with: as it is shown, or the whole of the frame.
    paint(ctx, time, paintVideo) {
      const cut = cuts.find(({ start, end }) => time >= start && time < end);
      if (!cut) return false;
      const { width, height } = ctx.canvas;
      // The floor and smoke are too soft to show more detail than this, and a phone cannot keep up at full size.
      const scale = Math.min(1, 960 / Math.max(width, height));
      // Average a few instants within the exposure so the passing road blurs like a real camera.
      drawView(scene, sceneContext, Math.round(width * scale), Math.round(height * scale), time,
        cut === rear ? 'rear' : 'road', [-.01, -.005, 0, .005, .01]);
      const angle = replayDriftAngleAt(course, time);
      // The view grows out of its corner over the video and goes back into it, so the eye follows which is which.
      const edge = Math.min(time - cut.start, cut.end - time);
      const along = wipe ? Math.max(0, Math.min(1, edge / replayWipeSwap)) : 1;
      const grown = along * along * (3 - 2 * along);
      if (grown < 1) {
        paintVideo(ctx);
        paintFilmFrame(sceneContext, angle, grown);
      }
      const whole = { x: 0, y: 0, w: width, h: height };
      const corner = wipe ? replayWipeBox(width, height, wipe) : null;
      paintPicture(ctx, mixReplayWipeBox(corner ?? whole, whole, grown), box => {
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(scene, box.x, box.y, box.w, box.h);
      });
      if (grown < 1) return true;
      paintFilmFrame(ctx, angle);
      // Once the view fills the frame, the video takes the corner it left.
      if (wipe) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, (edge - replayWipeSwap) / .15);
        paintPicture(ctx, corner, box => {
          ctx.beginPath();
          ctx.rect(box.x, box.y, box.w, box.h);
          ctx.clip();
          ctx.translate(box.x, box.y);
          ctx.scale(box.w / width, box.h / height);
          paintVideo(ctx, true);
        });
        ctx.restore();
      }
      return true;
    },
    // Between the cuts, the view from the car stays in a corner of the video.
    paintWipe(ctx, time) {
      const shown = Math.min(1, time / .4, (course.duration - time) / .4);
      if (!wipe || !(shown > 0) || cuts.some(({ start, end }) => time >= start && time < end)) return false;
      const { width, height } = ctx.canvas;
      const corner = replayWipeBox(width, height, wipe);
      // A phone draws this on every frame of the video, so it is no larger than it will be seen.
      const scale = Math.min(1, 480 / Math.max(corner.w, corner.h));
      drawView(inset, insetContext, Math.round(corner.w * scale), Math.round(corner.h * scale), time, 'road', [0]);
      ctx.save();
      ctx.globalAlpha = shown;
      paintPicture(ctx, corner, box => {
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(inset, box.x, box.y, box.w, box.h);
      });
      ctx.restore();
      return true;
    },
    dispose() {
      floor.dispose();
      car?.dispose();
      scene.width = scene.height = backdrop.strip.width = backdrop.strip.height = 0;
      if (inset) inset.width = inset.height = 0;
    },
  };
}
