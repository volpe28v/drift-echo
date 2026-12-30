// The rubber that the rear wheels leave in a video whose camera stands still, where the car slides.

// It is laid along the course the 3D replay drives, which is the smooth line through where the car was found: a mark
// drawn through every place the car was read at would shake as the readings do. For each rear wheel its places one
// after another, as they lie in the picture: where the two edges of the mark are there, `narrow` for the mark and
// `wide` for its soft edge, and how dark it is. Null parts one mark from the next. It is as faint as under a camera
// that moves: it is to be seen on the floor, and not to draw the eye from the car.
function layStillRubber(course) {
  const { points, projection, origin, carLength } = course, size = course.carScale || 1, slides = driveSlides(course), faint = .34;
  const inPicture = (x, z) => {
    const across = origin.x + x * carLength, along = origin.y + z * carLength;
    return projection ? projection.toImage(across, along) : { x: across, y: along };
  };
  return [-.18, .18].map(aside => {
    const laid = [];
    let dark = 0, last = null;
    points.forEach((point, i) => {
      const before = points[i - 1], after = points[i + 1] ?? point;
      const parted = !before || point.t - before.t > .2 || Math.hypot(point.x - before.x, point.z - before.z) > 1.2;
      const from = parted ? point : before;
      if (parted || !Number.isFinite(point.heading)) {
        dark = 0;
        last = null;
        if (laid.length && laid.at(-1)) laid.push(null);
        if (!Number.isFinite(point.heading)) return;
      }
      const passed = point.t - from.t, span = after.t - from.t;
      const fast = span > 0 && Math.hypot(after.x - from.x, after.z - from.z) / span > .8;
      const slid = fast && slides[i] !== null ? Math.min(1, Math.max(0, (Math.abs(slides[i]) - 12) / 22)) : 0;
      dark += (slid - dark) * Math.min(1, 7.5 * passed);
      const cos = Math.cos(point.heading), sin = Math.sin(point.heading);
      const x = point.x + (-cos * .31 - sin * aside) * size, z = point.z + (-sin * .31 + cos * aside) * size;
      // A wheel that has hardly gone on lays no new piece.
      if (last && Math.hypot(x - last.x, z - last.z) < .06 * size) return;
      laid.push(last = { x, z, t: point.t, dark: dark * faint });
    });
    // The edges lie across the way the wheel goes on, which is read from the places on either side of each.
    return laid.map((at, i) => {
      if (!at) return null;
      const a = laid[i - 1] ?? at, b = laid[i + 1] ?? at, far = Math.hypot(b.x - a.x, b.z - a.z);
      if (!far) return null;
      const dx = (b.x - a.x) / far, dz = (b.z - a.z) / far;
      const edge = half => {
        const left = inPicture(at.x - dz * half * size, at.z + dx * half * size), right = inPicture(at.x + dz * half * size, at.z - dx * half * size);
        return left && right ? [left.x, left.y, right.x, right.y] : null;
      };
      const wide = edge(.05), narrow = edge(.028);
      return wide && narrow ? { t: at.t, dark: at.dark, wide, narrow } : null;
    });
  });
}

// The pieces of the marks that are laid from one moment to the next, each of them once: `next` holds how far each
// track has been laid, and is moved on. A piece reaches over two places of its track, so that it lies over the piece
// before it and no gap shows between them. Each is given as the corners around it, with how dark it is.
function stillRubberUntil(tracks, next, time, width, height) {
  const pieces = [];
  tracks.forEach((track, k) => {
    for (; next[k] < track.length && !(track[next[k]]?.t > time); next[k]++) {
      const i = next[k], at = track[i], middle = track[i - 1];
      if (!at || !middle) continue;
      const from = track[i - 2] ?? null, dark = from ? middle.dark : Math.max(middle.dark, at.dark);
      if (dark < .017) continue;
      const edges = from ? [from, middle, at] : [middle, at], xs = [], ys = [];
      for (const { wide } of edges) { xs.push(wide[0], wide[2]); ys.push(wide[1], wide[3]); }
      if (Math.max(...xs) < 0 || Math.max(...ys) < 0 || Math.min(...xs) > width || Math.min(...ys) > height) continue;
      const around = band => [...edges.map(edge => [edge[band][0], edge[band][1]]), ...edges.map(edge => [edge[band][2], edge[band][3]]).reverse()];
      pieces.push({ wide: around('wide'), narrow: around('narrow'), dark,
        left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) });
    }
  });
  return pieces;
}
