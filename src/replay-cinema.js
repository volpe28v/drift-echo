// The drive as a film of it would be cut: close along the body, low beside the road, from high over a bend, and before
// something of the place that the car comes into. A near picture and a wide one take turns, and so do a low one and a high one.
// Like the broadcast, all of it is told by the course and the place alone: the same moment is always the same picture.

// How long each may be watched, in seconds: the least, what is usual, and the most. Short ones and ones that stay for a whole
// bend follow one another, near and wide in turn.
const replayCinemaLengths = { skim: [1.8, 2.4, 3], tail: [1.8, 2.4, 3.2], low: [1.8, 2.6, 3.2], curb: [1.6, 2.1, 2.8],
  tele: [2.8, 4.2, 5.4], corner: [2.4, 3.2, 4], crane: [4.4, 5.6, 6.6], bend: [4.6, 6, 7], over: [2.8, 3.6, 4.4], sight: [2, 3, 3.8], high: [2.4, 3.2, 4] };
const replayCinemaOrder = ['tele', 'skim', 'crane', 'low', 'sight', 'tail', 'bend', 'curb', 'over', 'low', 'tele', 'skim', 'corner', 'curb', 'crane', 'tail'];
const replayCinemaNear = ['low', 'curb', 'skim', 'tail'], replayCinemaWide = ['tele', 'sight', 'corner', 'crane', 'bend', 'over'];
// The last seconds of a drive are left uncut, as the medley leaves them.
const replayCinemaEnd = 3;
// A near picture begins this long before the car lets go of its line, where a cut can be had there.
const replayCinemaAhead = .25;
// How far a camera beside the road is tipped over, in radians: about ten degrees low on the ground, and four further up.
const replayCinemaTilt = { low: .17, corner: .07 };
// Cameras that go with the car, close to its body: as the seats are told, and mirrored for its other side. Every logo of the
// racing cars is either whole in their picture or has nothing of it there, on every car, in every shape of a screen, and all the
// way from the first `lens` to the second.
const replayCinemaMounts = {
  skim: { along: -.4, up: .14, across: .54, yaw: -.5, pitch: .03, lens: [.7, .76] },
  tail: { along: -.91, up: .3, across: .44, yaw: -.5, pitch: .2, lens: [.72, .8] },
};
// How much smoke may lie before the car: more of it hides its paint.
const replayCinemaMist = .35;
// How much of the width of a picture the car has to take in one that turns after it, and as the one from far down the road begins.
const replayCinemaSmall = .08, replayCinemaFirst = .17;
// How near to a lens anything of the place may be: to one that stands, and to one that goes by with the car.
const replayCinemaClear = { stands: .16, rides: .07 };

// How far a place is from the body of a car, in lengths.
function replayBodyApart({ x, z, heading }, scale, [ex, ey, ez]) {
  const dx = ex - x, dz = ez - z, along = Math.abs(dx * Math.cos(heading) + dz * Math.sin(heading)), across = Math.abs(dz * Math.cos(heading) - dx * Math.sin(heading));
  return Math.hypot(Math.max(0, along - .5 * scale), Math.max(0, across - .25 * scale), Math.max(0, ey - .4 * scale));
}

// Where a place falls in the picture: across and up from its middle, 1 at its edge. A wide picture has the least height,
// and a narrow one the least width, so each is asked for in the shape that shows less of it.
function replayCinemaSeen({ eye, yaw, pitch, tilt, lens }) {
  const { camera } = aimedReplayCamera(null, ...eye, yaw, pitch, tilt, 1);
  return (x, y, z) => {
    const [across, up, ahead] = camera(x, y, z);
    return ahead > .05 ? [across / ahead * lens * 2, up / ahead * lens * 2 * 2.17, ahead] : null;
  };
}

function rideReplayCinema(course, time, { mount, side, scale, progress }) {
  const pose = replayPoseAt(course, time), cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
  const along = mount.along * scale, aside = mount.across * side * scale;
  return { eye: [pose.x + cos * along - sin * aside, mount.up * scale, pose.z + sin * along + cos * aside], yaw: pose.heading + mount.yaw * side,
    pitch: mount.pitch, tilt: 0, lens: mount.lens[0] + (mount.lens[1] - mount.lens[0]) * progress };
}

// After the car from where the camera stands. `share` is how much of the width it fills, and the lens draws in a little meanwhile.
function followReplayCinema(course, time, eye, [before, high], share, [widest, longest], progress, tilt = 0, subjectAt = replaySubjectAt) {
  const subject = subjectAt(course, time, before, before), lens = replayZoom(eye, subject, share, widest, longest);
  return { ...aimReplayCamera(eye, [subject.x, high, subject.z], lens * (1 + .14 * progress)), tilt };
}
// Each tells the lens from what was settled for its shot. `progress` runs from 0 to 1 over the length that it was settled for.
const replayCinemaShots = {
  skim: rideReplayCinema,
  tail: rideReplayCinema,
  // On the ground beside the road, looking up at the car as it comes, and after it as it goes.
  low: (course, time, { eye, tilt, scale, progress, subjectAt }) => followReplayCinema(course, time, eye, [.1, .24 * scale], .28 * scale, [.44, 2.3], progress, tilt, subjectAt),
  // Over a kerb or a wall, close to what goes by.
  curb: (course, time, { eye, scale, progress, subjectAt }) => followReplayCinema(course, time, eye, [.08, .17 * scale], .34 * scale, [.5, 2], progress, 0, subjectAt),
  // The camera of the broadcast beside the road, tipped over a little.
  corner: (course, time, { eye, tilt, scale, progress, subjectAt }) => followReplayCinema(course, time, eye, [.25, .16 * scale], .24 * scale, [.62, 2.4], progress, tilt, subjectAt),
  // A whole bend, from the way in to the way out.
  bend: (course, time, { eye, scale, progress, subjectAt }) => followReplayCinema(course, time, eye, [.3, .12 * scale], .22 * scale, [.6, 1.9], progress, 0, subjectAt),
  // From far down the road through a long lens, with the car coming on and growing, until it goes by.
  tele(course, time, { eye, from, share, scale, subjectAt = replaySubjectAt }) {
    const subject = subjectAt(course, time, .12, .12), far = Math.hypot(subject.x - eye[0], eye[1], subject.z - eye[2]);
    return aimReplayCamera(eye, [subject.x, .18 * scale, subject.z], Math.max(.5, Math.min(4, share * Math.sqrt(from * far))));
  },
  // On an arm that swings about the stretch of road, and comes down to it or rises from it.
  crane(course, time, { middle, turn, sweep, out, high, scale, progress, subjectAt }) {
    const ease = progress * progress * (3 - 2 * progress), at = turn + sweep * (ease - .5);
    const eye = [middle[0] + Math.cos(at) * out, high[0] + (high[1] - high[0]) * ease, middle[1] + Math.sin(at) * out];
    return followReplayCinema(course, time, eye, [.3, .14 * scale], .22 * scale, [.58, 1.8], progress, 0, subjectAt);
  },
  // High over a stretch of the road, and not with the car: it turns a little and draws in, and the car draws the line.
  over(course, time, { eye, yaw, pitch, lens, progress }) {
    return { eye: [eye[0], eye[1] * (1.02 - .04 * progress), eye[2]], yaw: yaw + .06 * (progress - .5), pitch, tilt: 0, lens: lens * (.95 + .08 * progress) };
  },
  // Stands still before something of the place, with the car on its way into the picture, and draws in to it.
  sight(course, time, { eye, yaw, pitch, lens, progress }) {
    return { eye, yaw, pitch, tilt: 0, lens: lens * (.95 + .09 * progress) };
  },
  // Where there is room for none of them.
  high(course, time, { room, yaw }) {
    return replayDroneAt(course, time, room, { yaw, pitch: .9, distance: 5.4, chase: 0 });
  },
};

// Where the car is at a share of the shot, and which way it goes there.
function replayCinemaWay(moments, share) {
  const i = Math.round(share * (moments.length - 1)), { pose } = moments[i], from = moments[Math.max(0, i - 2)].pose, to = moments[Math.min(moments.length - 1, i + 2)].pose;
  return { pose, way: Math.hypot(to.x - from.x, to.z - from.z) > .05 ? Math.atan2(to.z - from.z, to.x - from.x) : pose.heading };
}
// Beside where the car is at some moment of the shot. `outs` tells how far beside its line, from the side and the place.
function besideReplayCinema(moments, { scale }, shares, outs, tilt = 0) {
  return shares.flatMap(share => {
    const { pose, way } = replayCinemaWay(moments, share), at = (side, out) => [pose.x - Math.sin(way) * side * out, pose.z + Math.cos(way) * side * out];
    return [1, -1].flatMap(side => outs((out) => at(side, out)).map(([out, up]) => {
      const [x, z] = at(side, out);
      // The far end of the picture goes up where the car comes from.
      return { eye: [x, up, z], tilt: tilt * side, scale };
    }));
  });
}
// How far beside the line of the car the first thing stands, as a wall or the grass, and where there is room again behind it.
function edgeReplayCinema(at, standing, scale) {
  let before = 2.2, behind = null;
  for (let out = .5; out < 2.4; out += .1) {
    const stands = standing?.at(at(out)[0], .13, at(out)[1], .11) ?? false;
    if (stands && before === 2.2) before = out - .1;
    if (!stands && before < 2.2) { behind = out; break; }
  }
  return { before: Math.max(.5, before), behind, least: .74 * scale };
}

// The places a shot could be taken from, those that are wanted most first.
const replayCinemaPlaces = {
  skim: (_moments, { scale }) => [1, -1].map(side => ({ mount: replayCinemaMounts.skim, side, scale })),
  tail: (_moments, { scale }) => [1, -1].map(side => ({ mount: replayCinemaMounts.tail, side, scale })),
  // On the near side of what stands along the road: in the grass or behind a wall nothing would be seen from the ground.
  low: (moments, set) => besideReplayCinema(moments, set, [.5, .4, .6, .3, .7, .85], at => {
    const { before, least } = edgeReplayCinema(at, set.standing, set.scale);
    return [before, before - .2, 1, 1.25].filter(out => out >= least && out <= before).flatMap(out => [.1, .2].map(up => [out, up * set.scale]));
  }, replayCinemaTilt.low),
  curb: (moments, set) => besideReplayCinema(moments, set, [.5, .4, .6, .3, .7, .85], at => {
    const { before, behind, least } = edgeReplayCinema(at, set.standing, set.scale);
    return [...behind === null ? [] : [[behind + .06, .31], [behind + .2, .36], [behind + .5, .42]], [Math.min(before, 1.3), .15], [.85 * set.scale, .15], [Math.min(before, 1.1), .24]].filter(([out]) => out >= least && out < 2.3);
  }),
  corner: (moments, { scale, ...set }) => besideReplayCinema(moments, { scale, ...set }, [.55, .45, .65, .35, .75], () => [1.7, 2.1, 1.4].map(out => [out * scale, .42 * scale]), replayCinemaTilt.corner),
  bend: (moments, set) => replayCinemaTurned(moments) < 1.2 ? [] : besideReplayCinema(moments, set, [.5, .35, .65], () => [2.3, 2.9, 1.8, 3.6].flatMap(out => [.75, 1.25].map(up => [out, up]))),
  tele(moments, { scale }) {
    const start = moments[0].pose;
    return [.85, .7, 1].flatMap(share => {
      const { pose, way } = replayCinemaWay(moments, share);
      return [0, 1.4, 2.8, 4.2].flatMap(beyond => [1, -1].flatMap(side => [1, 1.5].flatMap(out => [.4, .9, 1.6].map(up => {
        const eye = [pose.x + Math.cos(way) * beyond - Math.sin(way) * side * out * scale, up, pose.z + Math.sin(way) * beyond + Math.cos(way) * side * out * scale];
        // It is large enough from the start: seen from before it is narrow, and the lens is longer.
        const aside = Math.atan2(start.z - eye[2], start.x - eye[0]) - start.heading, wide = Math.abs(Math.sin(aside)) + .43 * Math.abs(Math.cos(aside));
        return { eye, scale, share: Math.max(.24, Math.min(.46, .23 / wide)), from: Math.hypot(start.x - eye[0], up, start.z - eye[2]) };
      })))).filter(({ from }) => from > 4.6);
    });
  },
  crane(moments, { scale }) {
    const middle = ['x', 'z'].map(key => moments.reduce((sum, { pose }) => sum + pose[key], 0) / moments.length);
    return [0, 1, 2, 3, 4, 5, 6, 7].flatMap(k => [[3.3, .95], [.9, 3]].flatMap(high => [.9, -.9].flatMap(sweep => [2.9, 3.8].map(out => ({ middle, turn: k * Math.PI / 4, sweep, out, high, scale })))));
  },
  over(moments, { course, start, length }) {
    // What is shown is more of the road than is driven meanwhile, so that its bend is seen.
    const around = [];
    for (let t = start - 1.2; t <= start + length + 1.2; t += .15) around.push(replayPoseAt(course, t));
    const middle = key => (Math.min(...around.map(pose => pose[key])) + Math.max(...around.map(pose => pose[key]))) / 2, x = middle('x'), z = middle('z');
    let xx = 0, xz = 0, zz = 0;
    for (const pose of around) { xx += (pose.x - x) ** 2; xz += (pose.x - x) * (pose.z - z); zz += (pose.z - z) ** 2; }
    // The long way of the stretch lies across the picture.
    const across = Math.atan2(2 * xz, xx - zz) / 2, pitch = 1.26;
    return [9, 11.5, 7.5].flatMap(high => [across - Math.PI / 2, across + Math.PI / 2].map(yaw => {
      const back = high / Math.tan(pitch), eye = [x - Math.cos(yaw) * back, high, z - Math.sin(yaw) * back], seen = replayCinemaSeen({ eye, yaw, pitch, tilt: 0, lens: 1 });
      const most = Math.max(...around.map(pose => { const at = seen(pose.x, 0, pose.z); return at ? Math.max(Math.abs(at[0]), Math.abs(at[1])) : 9; }));
      return { eye, yaw, pitch, lens: Math.max(.5, Math.min(1.35, .74 / most)) };
    }));
  },
  sight(moments, { sights, scale }) {
    const list = [];
    for (const { corners, facing, loose } of sights) {
      const middle = [0, 1, 2].map(k => corners.reduce((sum, corner) => sum + corner[k], 0) / corners.length);
      for (const share of [.3, .42, .55]) {
        const { pose } = moments[Math.round(share * (moments.length - 1))], dx = pose.x - middle[0], dz = pose.z - middle[2], flat = Math.hypot(dx, dz);
        // From before it, and across the road from it.
        if (flat < 1.2 || (dx * facing[0] + dz * facing[1]) / flat < .5) continue;
        for (const beyond of [3, 2.2, 1.6, 4]) for (const lens of [.8, .66, 1]) for (const up of [.3, .6]) {
          const eye = [pose.x + dx / flat * beyond, up * scale, pose.z + dz / flat * beyond];
          // The car passes low in the picture, and what it passes stands over it.
          const pitch = Math.atan2(eye[1] - middle[1], flat + beyond) * .5 + Math.atan2(eye[1] - .2 * scale, beyond) * .5;
          list.push({ eye, yaw: Math.atan2(-dz, -dx), pitch: loose ? Math.max(pitch, -.1) : pitch, lens, whole: loose ? null : corners });
        }
      }
    }
    return list;
  },
  high: (_moments, { room }) => [-.85, .85, -2.2, 2.2].map(yaw => ({ room, yaw })),
};
// How far round the car goes in all, in radians.
function replayCinemaTurned(moments) {
  let turned = 0;
  for (let i = 4; i < moments.length; i += 2) {
    const [a, b, c] = [i - 4, i - 2, i].map(k => moments[k].pose), from = Math.atan2(b.z - a.z, b.x - a.x);
    if (Math.hypot(c.x - b.x, c.z - b.z) > .05 && Math.hypot(b.x - a.x, b.z - a.z) > .05) turned += mixReplayAngle(from, Math.atan2(c.z - b.z, c.x - b.x), 1) - from;
  }
  return Math.abs(turned);
}

// The smoke that hangs over the course at a moment, where the picture of the drive will have it.
function replayCinemaSmoke(puffs, time, scale) {
  const hung = [];
  for (const puff of puffs ?? []) {
    const age = time - puff.t, done = age / puff.life;
    if (age < 0) break;
    if (done >= .8) continue;
    const drift = .5 * (1 - Math.exp(-age / .5)), size = (puff.size + puff.growth * (1 - (1 - done) ** 2)) * scale;
    hung.push([puff.x + (puff.offsetX + puff.vx * drift) * scale, size * .55 + puff.rise * done * scale, puff.z + (puff.offsetZ + puff.vz * drift) * scale, size, puff.alpha * (1 - done) ** 1.5]);
  }
  return hung;
}
// How much of it is between the lens and the car, from its tail to its nose: 0 where the air is clear.
function mistReplayCinema(hung, [ex, ey, ez], pose, scale) {
  if (!hung.length) return 0;
  const lines = [-.36, 0, .36].map(along => {
    const dx = pose.x + Math.cos(pose.heading) * along * scale - ex, dy = .18 * scale - ey, dz = pose.z + Math.sin(pose.heading) * along * scale - ez, far = Math.hypot(dx, dy, dz);
    return [dx / far, dy / far, dz / far, far];
  }), middle = lines[1];
  let mist = 0;
  for (const [x, y, z, size, thick] of hung) {
    const px = x - ex, py = y - ey, pz = z - ez, all = px * px + py * py + pz * pz, by = px * middle[0] + py * middle[1] + pz * middle[2];
    // Most of it is nowhere near.
    if (all - by * by > (size + .4 * scale) ** 2) continue;
    for (const [dx, dy, dz, far] of lines) {
      const ahead = px * dx + py * dy + pz * dz, beside = all - ahead * ahead;
      if (ahead > .35 && ahead < far - .1 && beside < size * size) mist += thick * (1 - Math.sqrt(Math.max(0, beside)) / size) * Math.min(1, (ahead - .35) / 1.3) / 3;
    }
  }
  return mist;
}
// How much of the picture is taken by boards with names that its edge cuts through.
function cutReplayBoards(boards, view, whole) {
  const seen = replayCinemaSeen(view), [ex, , ez] = view.eye;
  let cut = 0;
  for (const { corners, facing } of boards) {
    if (corners === whole) continue;
    const dx = ex - (corners[0][0] + corners[1][0]) / 2, dz = ez - (corners[0][2] + corners[1][2]) / 2;
    const faced = dx * facing[0] + dz * facing[1], dy = view.eye[1] - corners[0][1];
    if (faced < 0 || faced * faced < .04 * (dx * dx + dy * dy + dz * dz)) continue;
    const at = corners.map(corner => seen(...corner)), there = at.filter(Boolean);
    if (!there.length) continue;
    const ends = [0, 1].map(k => [Math.min(...there.map(place => place[k])), Math.max(...there.map(place => place[k]))]);
    // What is behind the lens goes on over the edge.
    const parts = ends.map(([low, high]) => Math.max(0, Math.min(1, high) - Math.max(-1, low)) / 2), all = there.length === at.length && ends.every(([low, high]) => low > -1 && high < 1);
    if (!all) cut += parts[0] * parts[1];
  }
  return cut;
}
// How much of the car is hidden by what stands before it, from 0 to 1: looked for over all of its width in the picture, as
// a post of a gate near the lens hides half a car that is far away, and a wall all but its roof.
const replayCarSpots = [[-.8, .3], [.8, .3], [-.27, .3], [.27, .3], [-.5, .13], [.5, .13]];
function hiddenOfReplayCar(eye, pose, standing, scale) {
  if (!standing) return 0;
  const dx = pose.x - eye[0], dz = pose.z - eye[2], flat = Math.hypot(dx, dz) || 1, cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
  const half = (.5 * Math.abs(dx * sin - dz * cos) + .22 * Math.abs(dx * cos + dz * sin)) / flat * scale, near = .22 * scale / flat;
  let hid = 0;
  for (const [aside, up] of replayCarSpots)
    if (standing.between(eye, [pose.x - dx * near - dz / flat * aside * half, up * scale, pose.z - dz * near + dx / flat * aside * half])) hid++;
  return hid / replayCarSpots.length;
}
// Whether a pole or the like stands before what a picture is of. What it is made of itself is not in the way.
const hidesReplaySight = ({ eye, whole }, standing) => Boolean(whole && standing && [...whole, [0, 1, 2].map(k => whole.reduce((sum, corner) => sum + corner[k], 0) / whole.length)]
  .some(corner => standing.between(eye, corner.map((value, k) => eye[k] + (value - eye[k]) * .86))));
// How much of the width of a picture it takes.
function widthOfReplaySight(shot) {
  const seen = replayCinemaSeen({ tilt: 0, ...shot }), across = shot.whole.map(corner => seen(...corner)?.[0] ?? 0);
  return (Math.max(...across) - Math.min(...across)) / 2;
}
// How good a shot is from a place and until when, or nothing where it cannot be taken from there: the lens would be in
// something, or the car is not to be seen.
function judgeReplayCinema(kind, shot, moments, { course, room, standing, boards, scale, last }) {
  const begun = moments[0].time, step = moments[1].time - begun, [least] = replayCinemaLengths[kind];
  const rides = kind === 'skim' || kind === 'tail', fixed = kind === 'sight', turns = !rides && !fixed && kind !== 'over';
  let shown = 0, away = 0, misted = 0, mist = 0, first = null, turned = 0, before = null, good = 0, cut = 0, most = 0, count = 0, until = null, hidden = 0, thick = 0;
  // A post near a camera that turns would sweep through the picture, as wide as a house. Beside the road there is less room.
  if (turns && shot.eye && standing?.at(shot.eye[0], 1.1, shot.eye[2], replayCinemaNear.includes(kind) ? .7 : 1.3, .6)) return null;
  for (const { time, pose, others, hung, subjectAt } of moments) {
    const passed = time - begun, lens = replayCinemaShots[kind](course, time, { ...shot, subjectAt, progress: passed / (moments.at(-1).time - begun) }), { eye } = lens, [x, y, z] = eye;
    // From here on it is no good. It is cut away from before, if it was watched for long enough.
    let bad = x < room.left + .5 || x > room.right - .5 || z < room.far + .5 || z > room.close - .5 || standing?.at(x, y, z, Math.min(y - .02, replayCinemaClear[rides ? 'rides' : 'stands']))
      || others.some(other => replayBodyApart(other, scale, eye) < (fixed ? 1.4 : .2)) || replayBodyApart(pose, scale, eye) < (rides ? .08 : .3);
    if (!bad && turns) {
      if (before !== null) turned = Math.max(turned, Math.abs(mixReplayAngle(before, lens.yaw, 1) - before) / step);
      before = lens.yaw;
      // A camera on the ground that had to spin round would make one giddy.
      bad = turned > 4.2;
    }
    if (!bad && !rides) {
      const seen = replayCinemaSeen(lens), inside = at => at && Math.abs(at[0]) < .99 && Math.abs(at[1]) < .99, middle = seen(pose.x, .2 * scale, pose.z), cos = Math.cos(pose.heading), sin = Math.sin(pose.heading);
      if (shot.whole && !shot.whole.every(corner => { const at = seen(...corner); return at && Math.abs(at[0]) < .97 && Math.abs(at[1]) < .97; })) return null;
      // A camera that turns with the car has all of it in the picture, or a logo would be cut by its edge.
      if (!fixed) {
        const body = [[-.5, -.22], [-.5, .22], [.5, -.22], [.5, .22]].flatMap(([along, across]) => [.02, .38].map(up => seen(pose.x + (cos * along - sin * across) * scale, up * scale, pose.z + (sin * along + cos * across) * scale)));
        bad = !body.every(inside);
        // Nor is it lost in the picture, above all as that begins.
        if (!bad && turns) {
          const ends = body.map(([across]) => across), wide = (Math.max(...ends) - Math.min(...ends)) / 2;
          bad = wide < (passed < .8 ? replayCinemaFirst * (kind === 'tele' ? 1 : ['bend', 'crane'].includes(kind) ? .7 : .9) : replayCinemaSmall);
        }
      }
      // Where the camera stands still the car comes in from the side, and small, and not from under the lens.
      if (fixed && middle && Math.abs(middle[0]) < 1.4 && middle[2] < 2.4 * scale) return null;
      const hides = bad || fixed && !inside(middle) ? 0 : hiddenOfReplayCar(eye, pose, standing, scale);
      const open = !bad && hides < .5;
      // A thin post that the car passes behind gives the picture depth. More than that hides it.
      if (hides > .3 && !fixed) bad = true;
      hidden += hides;
      // At a cut the eye has to find the car at once.
      if (turns && passed < .8 && hides > .2) return null;
      if (!bad && inside(middle)) {
        // The smoke changes slowly, and is looked for every other time: that is much of the work.
        if (count % 2 === 0) thick = kind === 'over' ? 0 : mistReplayCinema(hung, eye, pose, scale);
        mist += thick;
        misted = thick > replayCinemaMist ? misted + step : 0;
        if (misted > (fixed ? .35 : .15)) bad = true;
        const side = Math.abs(mixReplayAngle(pose.heading, Math.atan2(z - pose.z, x - pose.x), 1) - pose.heading);
        if (side > .4 && side < 2) good++;
      }
      if (!bad && inside(middle) && open) {
        shown++;
        away = 0;
        first ??= passed;
      } else away += step;
      // A place that the car has left is cut away from soon after.
      if (fixed && first !== null && away > .5) bad = true;
    }
    if (bad) {
      until = time - Math.max(step, misted);
      break;
    }
    if (count++ % 3 === 0) {
      const share = cutReplayBoards(boards, { tilt: 0, ...lens }, shot.whole);
      cut += share;
      most = Math.max(most, share);
    }
  }
  until ??= moments.at(-1).time;
  if (until - begun < (last ? moments.at(-1).time - begun : least) - 1e-6) return null;
  cut /= Math.ceil(count / 3);
  // A picture that stands still, or nearly so, cuts no name that is large enough to be read. One that turns goes over them.
  if (most > (turns ? .12 : rides ? .07 : .025)) return null;
  const share = shown / count;
  if (turns && (share < .85 || hidden / count > .14)) return null;
  const worth = -cut * 20 - mist / count * .8 + good / count * .4 - turned * .1 - hidden / count * 6;
  // What the picture begins with is the place: the car is still to come.
  if (fixed) return first === null || first > 1.4 || first < .1 || shown * step < 1.15 || hidesReplaySight(shot, standing) ? null : { until, worth: worth + share - Math.abs(first - .8) * .3 + (shot.whole ? widthOfReplaySight(shot) * .5 : .1) };
  const reached = (until - begun) * .12;
  if (kind !== 'tele') return { until, worth: worth + reached + (kind === 'over' ? shot.lens * .2 : 0) };
  // Seen from before for most of the way.
  const ahead = moments.slice(0, Math.ceil(count * .6)).filter(({ pose }, i) => {
    const next = moments[i + 1].pose, far = Math.hypot(shot.eye[0] - pose.x, shot.eye[2] - pose.z), way = Math.hypot(next.x - pose.x, next.z - pose.z) || 1;
    return ((next.x - pose.x) * (shot.eye[0] - pose.x) + (next.z - pose.z) * (shot.eye[2] - pose.z)) / far / way > .5;
  }).length / Math.ceil(count * .6);
  return ahead < .55 ? null : { until, worth: worth + reached + ahead * .5 + Math.min(.9, shot.from * .1) };
}

// From above there is always a picture to be had, and only the side with the least before the car is looked for.
function hiddenInHighReplay(shot, moments, { course, standing, scale }) {
  return moments.reduce((sum, { time, pose, hung }, i) => {
    if (i % 4) return sum;
    const { eye } = replayCinemaShots.high(course, time, shot);
    return sum + hiddenOfReplayCar(eye, pose, standing, scale) + mistReplayCinema(hung, eye, pose, scale);
  }, 0);
}

// The moments when the car lets go of its line: its speed to the side rises from little to much.
function replaySlideStarts(course) {
  const from = course.points[0].t, step = .05, slide = [];
  for (let t = from; t < course.points.at(-1).t; t += step) {
    const [a, pose, b] = [t - .1, t, t + .1].map(at => replayPoseAt(course, at));
    slide.push(pose.gap ? 0 : Math.abs((b.z - a.z) * Math.cos(pose.heading) - (b.x - a.x) * Math.sin(pose.heading)) / .2);
  }
  const even = slide.map((_, i) => { const near = slide.slice(Math.max(0, i - 3), i + 4); return near.reduce((sum, value) => sum + value, 0) / near.length; });
  const much = [...even].sort((a, b) => a - b)[Math.floor(even.length * .85)] * .6, starts = [];
  let rest = true, low = 0;
  even.forEach((value, i) => {
    if (value < much * .6) { rest = true; low = i; } else if (rest && value > much) { rest = false; starts.push(from + low * step); }
  });
  return much > .2 ? starts : [];
}

// `place` is what the surroundings tell of themselves: what stands there, what is worth a picture, and where names are
// written. `parked` is the second car where it waits, and `chased` whether it drives after the first. `puffs` is the smoke.
function planReplayCinema(course, room, { standing = null, sights = [], boards = [] } = {}, { scale = 1, chased = false, parked = null, puffs = null } = {}) {
  const shots = [], end = Math.max(course.duration, course.points.at(-1).t), used = new Map(), slides = replaySlideStarts(course), known = new Map();
  const momentAt = time => {
    const key = Math.round(time * 1000);
    if (!known.has(key)) {
      // Every place that is looked at asks for the same ones.
      const subjects = new Map(), subjectAt = (_course, at, before) => {
        if (!subjects.has(before)) subjects.set(before, replaySubjectAt(course, at, before, before));
        return subjects.get(before);
      };
      known.set(key, { time, subjectAt, pose: replayPoseAt(course, time), hung: replayCinemaSmoke(puffs, time, scale), others: chased ? [replayChaserAt(course, time, scale)] : parked ? [parked] : [] });
    }
    return known.get(key);
  };
  for (let start = 0, i = 0; start < end; i++) {
    const wanted = replayCinemaOrder[i % replayCinemaOrder.length], alike = replayCinemaNear.includes(wanted) ? replayCinemaNear : replayCinemaWide, other = alike === replayCinemaNear ? replayCinemaWide : replayCinemaNear;
    // Instead of one that cannot be had here comes one that is as near, and was not seen for the longest.
    const rested = kinds => kinds.filter(kind => kind !== wanted).sort((a, b) => (used.get(a) ?? -1) - (used.get(b) ?? -1));
    let found = null;
    // What was seen just before waits until the others had their turn.
    const first = i - (used.get(wanted) ?? -9) < 4 ? [...rested(alike), wanted] : [wanted, ...rested(alike)];
    // First those that hold until the car lets go, so that a near one begins there. Then any.
    const wide = alike === replayCinemaWide ? first.map(kind => [kind, true]) : [];
    for (const [kind, holds] of [...wide, ...[...first, ...rested(other), 'high'].map(kind => [kind, false])]) {
      if (kind !== 'high' && shots.at(-1)?.kind === kind) continue;
      const rest = end - start, [least, usual, most] = replayCinemaLengths[kind], last = rest - replayCinemaEnd < 2.4, spare = rest - replayCinemaEnd;
      // What ends the drive stays for long, and is one that bears it.
      if (last ? kind !== 'high' && rest > most + 1 : spare < least) continue;
      // A wide picture is left for a near one as the car lets go.
      const slide = replayCinemaNear.includes(kind) ? undefined : slides.map(time => time - replayCinemaAhead - start).find(length => length >= least && length <= Math.min(most, spare));
      for (const length of holds ? [last ? null : slide].filter(Boolean) : last ? [rest] : [...new Set([Math.min(usual, spare), least])]) {
        const count = Math.max(2, Math.round(length / .1)), moments = Array.from({ length: count + 1 }, (_, k) => momentAt(start + length * k / count));
        const set = { course, room, standing, sights, boards, scale, start, length, last };
        let best = -Infinity;
        for (const place of replayCinemaPlaces[kind](moments, set)) {
          const judged = kind === 'high' ? { until: start + length, worth: -hiddenInHighReplay(place, moments, set) } : judgeReplayCinema(kind, place, moments, set);
          if (!judged || judged.worth <= best || holds && judged.until < start + length - 1e-6) continue;
          best = judged.worth;
          // `span` is what its movement was settled for, and it may be left before the end of that.
          found = { kind, start, length: judged.until - start, span: length, last, ...place };
        }
        if (found) break;
      }
      if (found) break;
    }
    // Rather than the same from above again, that stays a little longer, until something else is to be had.
    const before = shots.at(-1);
    if (found.kind === 'high' && before?.kind === 'high' && end - start > replayCinemaEnd + .4) {
      before.length += .4;
      before.span += .4;
      start += .4;
      i--;
      continue;
    }
    shots.push(found);
    used.set(found.kind, i);
    start = found.last ? end : start + found.length;
  }
  return shots;
}

const replayCinemaShotAt = (shots, time) => shots.findLast(({ start }) => start <= time) ?? shots[0];
function replayCinemaAt(course, shots, time) {
  const shot = replayCinemaShotAt(shots, time);
  return replayCinemaShots[shot.kind](course, time, { ...shot, progress: Math.max(0, Math.min(1, (time - shot.start) / shot.span)) });
}
