// What the pilot of the drone sees over its picture: how high it hangs, where it looks, how far the car is, and a frame
// that keeps to the car. All of it is read from the camera itself, so a movie made twice shows the same numbers.
const replayDroneCompass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

// Heights and distances as they would be beside a real car, on the same scale as the speed. The far side of the mat is north.
function replayDroneReadings(course, time, { eyeX, eyeHeight, eyeZ, yaw, pitch }, scale) {
  const metres = (course.lengthMm ?? 155) * .028 / (course.carScale || 1), pose = replayPoseAt(course, time);
  const heading = ((yaw / replayRadians + 90) % 360 + 360) % 360;
  return { height: eyeHeight * metres, distance: Math.hypot(eyeX - pose.x, eyeHeight - .15 * scale, eyeZ - pose.z) * metres,
    heading, toward: replayDroneCompass[Math.round(heading / 45) % 8], pitch: -pitch / replayRadians,
    kmh: replayDialAt(course, time, scale).kmh, lost: Boolean(pose.gap) };
}

// `strength` fades the whole of it in with the lens that leaves the footage.
function paintReplayDroneView(ctx, course, time, view, scale, strength = 1) {
  if (!(strength > 0)) return;
  const { width, height } = ctx.canvas, unit = Math.min(width, height), now = replayDroneReadings(course, time, view, scale);
  const ink = '#f4f8f6', live = '#7dffb0', line = Math.max(1, unit * .0032), middle = width / 2, level = height / 2;
  const mono = (size, weight = 600) => `${weight} ${unit * size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.lineCap = 'butt';
  ctx.textBaseline = 'middle';
  // A dark edge keeps the thin marks readable over a pale floor and over smoke.
  // It is a second stroke and not a blurred shadow, which costs a phone far more.
  const edge = 'rgba(0,0,0,.42)';
  ctx.lineJoin = 'round';
  const stroke = (color, draw) => {
    ctx.beginPath();
    draw();
    ctx.strokeStyle = edge;
    ctx.lineWidth = line * 2.4;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = line;
    ctx.stroke();
  };
  const write = (text, x, y, size, align = 'left', color = ink, weight) => {
    ctx.font = mono(size, weight);
    ctx.textAlign = align;
    ctx.strokeStyle = edge;
    ctx.lineWidth = line * 2.4;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  };
  const corners = (x, y, w, h, arm) => {
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.moveTo(x + sx * (w - arm), y + sy * h);
      ctx.lineTo(x + sx * w, y + sy * h);
      ctx.lineTo(x + sx * w, y + sy * (h - arm));
    }
  };
  // The frame of the finder, and its middle.
  stroke('rgba(244,248,246,.6)', () => corners(middle, level, middle - unit * .045, level - unit * .045, unit * .06));
  stroke('rgba(244,248,246,.7)', () => {
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(middle + x * unit * .012, level + y * unit * .012);
      ctx.lineTo(middle + x * unit * .03, level + y * unit * .03);
    }
  });

  // The compass runs along the top, under a mark for where the lens looks.
  const half = Math.min(unit * .3, width * .24), top = unit * .115, each = half / 50;
  stroke(ink, () => {
    for (let mark = Math.ceil((now.heading - 50) / 10) * 10; mark <= now.heading + 50; mark += 10) {
      const x = middle + (mark - now.heading) * each;
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + unit * (mark % 45 && mark % 30 ? .01 : .018));
    }
  });
  for (let i = Math.ceil((now.heading - 46) / 45); i * 45 <= now.heading + 46; i++) {
    write(replayDroneCompass[(i % 8 + 8) % 8], middle + (i * 45 - now.heading) * each, top + unit * .041, .033, 'center', i % 8 ? ink : '#ff6a5c');
  }
  write(`${String(Math.round(now.heading) % 360).padStart(3, '0')}° ${now.toward}`, middle, top - unit * .038, .032, 'center', live, 700);
  ctx.fillStyle = live;
  ctx.beginPath();
  ctx.moveTo(middle, top - unit * .002);
  ctx.lineTo(middle - unit * .01, top - unit * .016);
  ctx.lineTo(middle + unit * .01, top - unit * .016);
  ctx.fill();

  // The height on a scale at the left, a long mark for every whole metre. The scale moves, and the number stands still.
  const left = unit * .075, tall = unit * .17, metre = unit * .055;
  stroke(ink, () => {
    for (let mark = Math.max(0, Math.ceil((now.height - tall / metre) * 2)); mark / 2 <= now.height + tall / metre; mark++) {
      const y = level + (now.height - mark / 2) * metre;
      ctx.moveTo(left, y);
      ctx.lineTo(left + unit * (mark % 2 ? .01 : .02), y);
    }
  });
  write('ALT', left + unit * .04, level - unit * .042, .028, 'left', 'rgba(244,248,246,.8)');
  write(`${now.height.toFixed(1)}m`, left + unit * .04, level, .042, 'left', live, 700);

  // The car's distance and the tilt of the lens at the right.
  const right = width - unit * .075;
  write('DIST', right, level - unit * .084, .028, 'right', 'rgba(244,248,246,.8)');
  write(`${now.distance.toFixed(1)}m`, right, level - unit * .04, .036, 'right');
  write('CAM', right, level + unit * .012, .028, 'right', 'rgba(244,248,246,.8)');
  write(`${Math.round(now.pitch)}°`, right, level + unit * .055, .036, 'right');

  // The frame that follows the car, with its speed. Where the car was not seen there is nothing to follow.
  if (!now.lost) {
    const pose = replayPoseAt(course, time), [across, up, ahead] = view.camera(pose.x, .15 * scale, pose.z);
    if (ahead > .3) {
      const x = middle + across * view.focal / ahead, y = level - up * view.focal / ahead;
      const size = Math.min(unit * .3, Math.max(unit * .05, view.focal / ahead * .62 * scale));
      stroke(live, () => corners(x, y, size, size * .72, size * .24));
      write(`${Math.round(now.kmh)} km/h`, x, y + size * .72 + unit * .032, .033, 'center', live);
    }
  }
  ctx.restore();
}
