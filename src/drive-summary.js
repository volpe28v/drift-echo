// What a drive amounted to, read from the 3D course: its numbers and the line it drove.

// A slide counts as a drift from the angle at which the smoke starts unless the user moves it.
const driveDriftAngle = 14;
// The line darkens from the angle of a drift up to this one. Beyond it every slide is as dark as the line gets.
const driveLineFullAngle = 75;
const driveLineInks = [[196, 208, 202], [18, 58, 57]];
// The largest angle is one the car held for this long, so that a single misread frame is not the headline.
const drivePeakHold = .2;

// How far the car slides at each point of the course, in degrees to either side. Null where it stands still or was lost.
function driveSlides(course) {
  const { points } = course;
  return points.map((point, i) => {
    if (point.stopped || !Number.isFinite(point.travel) || !Number.isFinite(point.heading)) return null;
    const before = points[Math.max(0, i - 1)], after = points[Math.min(points.length - 1, i + 1)];
    const span = after.t - before.t;
    if (!(span > 0) || span > replayGap || Math.hypot(after.x - before.x, after.z - before.z) / span < .45) return null;
    return driftAngleDelta(toDegrees(point.heading - point.travel), 0);
  });
}

// The largest slide the car held, in degrees, the share of the moving time spent drifting, the longest drift in seconds, and how
// often the car went from a drift to one side straight into a drift to the other. Null for a car that never moved.
function summarizeDrive(course) {
  const { points } = course, slides = driveSlides(course);
  const drifts = [];
  let moving = 0, drifting = 0, peak = 0, held = [];
  for (let i = 1; i < points.length; i++) {
    const step = points[i].t - points[i - 1].t, slide = slides[i];
    if (slide === null || step > replayGap) {
      held = [];
      continue;
    }
    moving += step;
    // The smallest slide of the last moments is one the car held throughout them.
    held.push({ t: points[i].t, size: Math.abs(slide) });
    while (held.length > 1 && points[i].t - held[1].t >= drivePeakHold) held.shift();
    if (points[i].t - held[0].t >= drivePeakHold - 1e-9) peak = Math.max(peak, Math.min(...held.map(entry => entry.size)));
    if (Math.abs(slide) < driveDriftAngle) continue;
    drifting += step;
    const side = Math.sign(slide), last = drifts.at(-1);
    // A slide that dips under the angle for a moment is still the same drift.
    if (last?.side === side && points[i - 1].t - last.end <= .25) last.end = points[i].t;
    else drifts.push({ side, start: points[i - 1].t, end: points[i].t });
  }
  if (!moving) return null;
  // A flick shorter than this is a wobble, not a drift to count from or to.
  const lasting = drifts.filter(drift => drift.end - drift.start >= .2);
  let switches = 0;
  for (let i = 1; i < lasting.length; i++) {
    if (lasting[i].side !== lasting[i - 1].side && lasting[i].start - lasting[i - 1].end <= 1) switches++;
  }
  return { peak, share: drifting / moving, longest: drifts.reduce((most, drift) => Math.max(most, drift.end - drift.start), 0),
    switches };
}

// The course before the car has driven it, where the line is drawn as the drive goes.
const driveLineSketch = 'rgb(222, 219, 205)';

function driveLineInk(slide) {
  const depth = Math.max(0, Math.min(1, (Math.abs(slide ?? 0) - driveDriftAngle) / (driveLineFullAngle - driveDriftAngle)));
  const [light, dark] = driveLineInks;
  return `rgb(${light.map((value, i) => Math.round(value + (dark[i] - value) * depth)).join(', ')})`;
}

// Draws the course from above, darker where the car slid further. Returns where on the picture the car is at a time, as
// shares of its width and height, with the ways it points and moves there as angles on the picture (it moves no way
// while it stands still), so that the car can be shown moving without drawing the line again.
// With `gradual` the whole course is only sketched faintly, and asking where the car is at a time inks the line up to
// that time: the line then appears as the car drives it.
function paintDriveLine(canvas, course, slides, gradual = false) {
  const { points } = course;
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const { x, z } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, z);
    bottom = Math.max(bottom, z);
  }
  const width = 1200, margin = 36;
  const wide = Math.max(right - left, 1), deep = Math.max(bottom - top, 1);
  // A course much wider than deep still gets room to be read, and a deep one does not push the graphs off the screen.
  const height = Math.round(width * Math.max(.3, Math.min(.62, deep / wide)));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const scale = Math.min((width - 2 * margin) / wide, (height - 2 * margin) / deep);
  const place = ({ x, z }) => [width / 2 + (x - (left + right) / 2) * scale, height / 2 + (z - (top + bottom) / 2) * scale];
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = ctx.lineJoin = 'round';
  const stroke = (i, ink, thickness) => {
    if (points[i].t - points[i - 1].t > replayGap) return;
    ctx.strokeStyle = ink;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.moveTo(...place(points[i - 1]));
    ctx.lineTo(...place(points[i]));
    ctx.stroke();
  };
  if (gradual) {
    for (let i = 1; i < points.length; i++) stroke(i, driveLineSketch, 3);
  } else {
    // The deepest slides are drawn last, so that a later lap in a straight line does not cover them.
    for (const drifting of [false, true]) {
      for (let i = 1; i < points.length; i++) {
        if ((Math.abs(slides[i] ?? 0) >= driveDriftAngle) === drifting) stroke(i, driveLineInk(slides[i]), 7);
      }
    }
  }
  let inked = 1;
  return time => {
    for (; gradual && inked < points.length && points[inked].t <= time; inked++) {
      stroke(inked, driveLineInk(slides[inked]), 7);
    }
    const pose = replayPoseAt(course, time);
    if (pose.gap) return null;
    const [x, y] = place(pose);
    return { x: x / width, y: y / height, front: pose.heading, travel: pose.stopped ? null : pose.travel };
  };
}
