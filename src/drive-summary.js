// What a drive amounted to, read from the 3D course: how far the car slid along the line it drove.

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

// What the cards of a drive show of it: the line it drove, how far it slid along it, and the largest angle it held.
// The angle is the one the analysis tells, so that the opening card, the photo on the wall and the laptop say the same
// of one drive. Null for a car that never moved, which has no line and no angle to show.
function driveOnCards(course) {
  const slides = driveSlides(course);
  return slides.some(slide => slide !== null) ? { course, slides, peak: analyzeDrive(course).stats.peak } : null;
}
