// What a drive amounted to, read from the 3D course: its numbers and the line it drove.

// A slide counts as a drift from the angle at which the smoke starts unless the user moves it.
const driveDriftAngle = 14;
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
