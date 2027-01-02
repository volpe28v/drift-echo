// The lamps of a car as a lens sees them in the dark: each glows over its own edge, white where it is brightest and in its color
// around that, and a tail lamp leaves a streak of its light behind while the car slides or comes round.
// The streak is worked out from where the car was a moment ago, and nothing is kept from one picture to the next. So a
// picture is the same whether the drive was played up to it, stopped, wound back or written to a video.

// How much of it there is. `tail` and `head` are how far the glow of such a lamp reaches next to how it is by day, `strength` is
// how bright that of a tail lamp is, and `hot` how white the middle. `lasts` is how long a streak stays, in seconds, `bright` how
// bright it begins, and `wide` how far it goes to each side, in car lengths. `straight` is the share of it that a car leaves that
// does not slide. `wet` is how much of all that a wet road shows, and `air` how much of the beams hangs in the air.
// `least` is how small a glow gets at most, as a share of the height of the picture: of a car far away its two red dots are left.
// `ember` is how white the middle of a tail lamp burns, and `along` how much of its length glows. `burn` is how far a streak turns
// pale where it is bright: without it it stays red. `swift` is how fast the lamp goes sideways, in car lengths a second, where
// a streak begins to show and where all of it does. `rear` is how far the back of the car has to be turned to the lens for it,
// from where it begins to where all of it shows, as the cosine between them. Without it the side and the view from above do too.
// `street` is how much of a ring of light the lamps along a road have about them.
const replayGlows = {
  subtle: { tail: 1.12, head: 1.15, strength: .9, hot: .35, ember: 0, along: .5, lasts: .24, bright: .48, wide: .017, burn: 0, swift: [1.2, 4.5], rear: [.3, .75], straight: 0, wet: .15, air: 0, least: .022, street: 0 },
  mild: { tail: 1.35, head: 1.35, strength: 1, hot: .55, ember: .55, along: 1, burn: 1, swift: [0, 3], rear: null, lasts: .34, bright: .64, wide: .024, straight: .12, wet: .3, air: 0, least: .03, street: 0 },
  strong: { tail: 1.75, head: 1.65, strength: 1.1, hot: .95, ember: .95, along: 1, burn: 1, swift: [0, 3], rear: null, lasts: .46, bright: .85, wide: .034, straight: .2, wet: .45, air: .4, least: .045, street: 1 },
};
const replayGlow = replayGlows.subtle;

// In how many pieces a streak is drawn, and a beam.
const replayStreakSteps = 14, replayBeamSteps = 6;

// A band of light along a line of places before the lens, turned to the lens so that it is as wide from above as from behind.
// Each place is [point, half of the width, power]. Six corners for each piece, of five numbers each: where it is, how far across
// the band from -1 to 1, and how bright.
function replayLightBand(line, into) {
  const edges = line.map(([point, half, power], i) => {
    const [a] = line[Math.max(0, i - 1)], [b] = line[Math.min(line.length - 1, i + 1)], way = [0, 1, 2].map(k => b[k] - a[k]);
    const out = [point[1] * way[2] - point[2] * way[1], point[2] * way[0] - point[0] * way[2], point[0] * way[1] - point[1] * way[0]], long = Math.hypot(...out);
    return [-1, 1].map(edge => [...point.map((value, k) => long > 1e-9 ? value + out[k] / long * half * edge : value), edge, power]);
  });
  for (let i = 1; i < edges.length; i++) {
    const [a, b] = edges[i - 1], [c, d] = edges[i];
    into.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
}

// The streaks of both tail lamps, as the corners of their bands: { above, below }. Null where there is nothing to see.
// `placeAt` tells the car at a moment, `camera` the lens, and `from` when the drive begins. `wide` is how wide the car is drawn
// next to its model. `dark` is how dark the place is, and `mirrored` how much of a place over it its ground
// shows: where that is wet the streaks are `below` in it too.
function replayStreaksOf(placeAt, time, { camera, from = -Infinity, scale = 1, wide = 1, lamps, dark = 1, mirrored = null }, glow = replayGlow) {
  const [back, height, across] = lamps.tail, smooth = value => { const v = Math.max(0, Math.min(1, value)); return v * v * (3 - 2 * v); }, [slow, fast] = glow.swift;
  // How much of its back the car shows right now. As it turns away the streaks go, all of each at once, and then there is nothing to work out.
  const start = time < from ? null : placeAt(time);
  if (!start) return null;
  const cos = Math.cos(start.heading), sin = Math.sin(start.heading), tailNow = [start.x + cos * back * scale, height * scale, start.z + sin * back * scale], eyeward = camera(...tailNow);
  const backward = camera(tailNow[0] - cos, tailNow[1], tailNow[2] - sin).map((value, k) => value - eyeward[k]);
  const facing = -backward.reduce((sum, value, k) => sum + value * eyeward[k], 0) / (Math.hypot(...eyeward) || 1);
  const shown = glow.rear ? smooth((facing - glow.rear[0]) / (glow.rear[1] - glow.rear[0])) : 1;
  if (!shown) return null;
  // The pieces are short where the streak begins, and longer where it has faded.
  const ago = i => glow.lasts * (i / replayStreakSteps) ** 1.6, moments = [];
  for (let i = 0; i <= replayStreakSteps; i++) {
    const at = time - ago(i), place = at < from ? null : placeAt(at), last = moments.at(-1);
    // What was not seen, or is a leap, ends the streak.
    if (!place || place.gap || (last && Math.hypot(place.x - last.x, place.z - last.z) > 12 * (ago(i) - ago(i - 1)) * scale)) break;
    moments.push({ x: place.x, z: place.z, cos: Math.cos(place.heading), sin: Math.sin(place.heading), roll: place.roll, pitch: place.pitch });
  }
  if (moments.length < 2) return null;
  const above = [], below = [], end = moments.length - 1, [now] = moments;
  let most = 0;
  for (const side of [-1, 1]) {
    // Where the lamp was, with the body as it leaned.
    const world = moments.map(({ x, z, cos, sin, roll, pitch }) => {
      const [along, up, aside] = replayLeaned([back, height, across * side], roll, pitch);
      return [x + (cos * along - sin * aside * wide) * scale, z + (sin * along + cos * aside * wide) * scale, up * scale];
    });
    const powers = moments.map(({ cos, sin }, i) => {
      // How fast the lamp goes sideways there, in car lengths a second: that, and not the speed, is what draws the streak.
      const before = Math.min(end, i + 1), after = Math.max(0, i - 1), took = (ago(before) - ago(after)) * scale;
      const x = (world[after][0] - world[before][0]) / took, z = (world[after][1] - world[before][1]) / took;
      const swept = smooth((Math.abs(z * cos - x * sin) - slow) / (fast - slow)), speed = Math.min(1, Math.hypot(x, z) / 3);
      // A tail lamp shines back. From beside the car less of it is seen, and from ahead nothing, but from high up the line it draws is.
      const [right, close, up] = world[i], here = camera(right, up, close), far = Math.hypot(...here) || 1;
      const [toward, high] = [camera(right - cos, up, close - sin), camera(right, up + 1, close)].map(to => to.map((value, k) => value - here[k])).map(way => -(here[0] * way[0] + here[1] * way[1] + here[2] * way[2]) / far);
      const seen = Math.max(0, Math.min(1, .4 + .9 * toward + 1.1 * Math.max(0, high))), lens = Math.max(0, Math.min(1, (here[2] - .3) / .7));
      // Right behind the car it would lie over the plate and the logos between the lamps, so there it is all but left out.
      const dx = right - now.x, dz = close - now.z, behind = -(dx * now.cos + dz * now.sin) / scale + back, aside = Math.abs(dz * now.cos - dx * now.sin) / (scale * wide * across);
      const covering = smooth((1.05 - aside) * 4) * smooth((.9 - behind) * 2);
      return shown * glow.bright * dark * (1 - ago(i) / glow.lasts) ** 1.4 * (glow.straight * speed + (1 - glow.straight) * swept) * seen * lens * (1 - .88 * covering);
    });
    // An end that was cut off has no edge.
    powers[end] = 0;
    most = Math.max(most, ...powers);
    for (const [way, share, into] of mirrored ? [[1, 1, above], [-1, glow.wet, below]] : [[1, 1, above]]) {
      replayLightBand(world.map(([x, z, up], i) => {
        // Far away it thins out less than the car does, as a glow does.
        const point = camera(x, up * way, z);
        return [point, glow.wide * scale * (1 - .45 * ago(i) / glow.lasts) * (1 + .15 * Math.max(0, Math.min(8, point[2] / scale - 3))), powers[i] * share * (way < 0 ? mirrored(x, up, z) : 1)];
      }), into);
    }
  }
  return most > .01 ? { above, below } : null;
}

// The beams of both headlamps in the air before the car. `point` is a place in the car for the lens, and `size` its length there.
function replayAirBeamsOf(point, size, lamps, power) {
  const corners = [];
  if (!(power > 0)) return corners;
  for (const side of [-1, 1]) {
    const line = Array.from({ length: replayBeamSteps + 1 }, (_, i) => {
      const far = (i / replayBeamSteps) ** 1.5 * 1.9;
      return [point([lamps.head[0] + far, lamps.head[1] - far * .035, (lamps.head[2] + far * .05) * side]), (.03 + far * .15) * size, power * (1 - i / replayBeamSteps) ** 1.7];
    });
    // Looked at along itself a beam is no band any more, and only its lamp is left.
    const [from] = line[0], [to] = line.at(-1), way = to.map((value, k) => value - from[k]), long = Math.hypot(...way) * Math.hypot(...from) || 1;
    const aside = Math.sqrt(Math.max(0, 1 - (way.reduce((sum, value, k) => sum + value * from[k], 0) / long) ** 2));
    for (const place of line) place[2] *= Math.min(1, aside * 1.6) * Math.max(0, Math.min(1, (place[0][2] - .3) / .9));
    replayLightBand(line, corners);
  }
  return corners;
}

const replayBandVertexShader = `
  attribute vec3 place;
  attribute vec2 shine;
  uniform vec4 projection;
  varying vec2 at;
  void main() {
    at = shine;
    gl_Position = vec4(place.xy * projection.xy, projection.z * place.z + projection.w, place.z);
  }
`;

const replayBandFragmentShader = `
  precision highp float;
  // Its color, and what it turns to where it is bright.
  uniform vec3 tint;
  uniform vec3 burnt;
  varying vec2 at;
  void main() {
    float across = at.x * at.x, light = at.y * (exp(-across * 5.) - exp(-5.)) * 1.01;
    gl_FragColor = vec4(mix(tint, burnt, smoothstep(.30, .85, light)) * light, light * .8);
  }
`;
