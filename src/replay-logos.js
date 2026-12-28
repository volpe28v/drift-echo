// The logos of enjoy smile Co. on boards, cloths and stickers about the places the car is driven in. Their drawings are in
// replay-cabin-logos.js. They are shown by leave of their owner, for a page that earns nothing.

// `name` with its middle at `x` and `y`, `wide` across. In one `ink` where it is printed in a single color.
function paintReplayLogo(c, name, x, y, wide, ink) {
  const { wide: w, tall: h, shapes } = replayCabinLogoShapes[name], fade = c.createLinearGradient(0, 0, 0, h);
  for (const [at, color] of replayCabinLogoFade) fade.addColorStop(at, color);
  c.save();
  c.translate(x, y);
  c.scale(wide / w, wide / w);
  c.translate(-w / 2, -h / 2);
  for (const [fill, way, line, width] of shapes) {
    const path = new Path2D(way);
    if (fill) { c.fillStyle = ink ?? (fill === 'fade' ? fade : fill); c.fill(path); }
    if (line) { c.strokeStyle = line; c.lineWidth = width; c.stroke(path); }
  }
  c.restore();
}

// Where the logos of a row go on a board of `w` by `h`: [name, x, y, wide]. A long one is lower than a round one, so that
// each has about the same weight, and all of them shrink together where the board is short.
function replayLogoRow(names, w, h, margin = .11) {
  const room = h * (1 - margin * 2), sizes = names.map(name => {
    const { wide, tall } = replayCabinLogoShapes[name], high = room * Math.min(1, Math.sqrt(3.4 * tall / wide));
    return high * wide / tall;
  });
  const space = w - h * margin * 2, gap = h * .26, full = sizes.reduce((sum, size) => sum + size, 0) + gap * (names.length - 1);
  const share = Math.min(1, space / full), spread = Math.min(h * .8, (space - full * share) / (names.length + 1));
  let x = (w - full * share - spread * (names.length - 1)) / 2;
  return names.map((name, i) => {
    const wide = sizes[i] * share, middle = x + wide / 2;
    x += wide + gap * share + spread;
    return [name, middle, h / 2, wide];
  });
}

// The long boards at the side of a road: the ground, the color of the edges, and what stands on it.
const replayLogoBoards = [
  ['#141d4a', '#f39838', ['ballWhite', 'smileWhite', 'ballWhite']],
  ['#f4f2ea', '#e07a1c', ['mrd', 'hrd', 'mrd']],
  ['#0c0d10', '#f39838', ['mrdOrange', 'zero', 'mrdOrange']],
  ['#f3c515', '#17140a', ['labo', 'laboBar', 'labo']],
  ['#f7f6f0', '#2c6fb3', ['ball', 'smile', 'ball']],
];

// `stretch` is how much wider the board is shown than it is painted.
function paintReplayLogoBoard(c, w, h, [back, edge, names], stretch = 1) {
  c.fillStyle = back;
  c.fillRect(0, 0, w, h);
  c.fillStyle = edge;
  c.fillRect(0, 0, w, h * .06);
  c.fillRect(0, h * .94, w, h * .06);
  c.save();
  c.scale(1 / stretch, 1);
  for (const place of replayLogoRow(names, w * stretch, h)) paintReplayLogo(c, ...place);
  c.restore();
}

// What is stuck and hung about the garages, on the sheet of its pictures: [x, y, wide, tall], the ground, or none where the
// logo is cut out along its own edge, and the logos.
const replayGarageLogos = {
  signBand: [1096, 870, 940, 217, null, ['smileBand']],
  doorSmile: [1210, 1250, 640, 124, null, ['smileWhite']],
  stickMrdOrange: [1210, 1385, 340, 86, null, ['mrdOrange']],
  stickMrd: [1570, 1385, 360, 108, '#f2f0e8', ['mrd']],
  stickHrd: [1130, 320, 320, 160, '#f2f0e8', ['hrd']],
  stickZero: [1470, 320, 340, 159, null, ['zero']],
  stickBall: [1830, 320, 200, 200, null, ['ball']],
  stickLabo: [1130, 500, 188, 160, '#f3c515', ['labo']],
  stickBar: [1340, 500, 440, 116, '#f2f0e8', ['laboBar']],
};
// The cloth that hangs from a rail, with its logos one under the other.
const replayGarageFlag = { at: [1130, 1525, 320, 512], logos: [['ballWhite', .5, .2, .52], ['smileWhite', .5, .43, .84], ['mrdOrange', .5, .58, .62], ['zero', .5, .79, .62]] };

function paintReplayGarageLogos(c, put) {
  for (const [name, [x, y, w, h, back, names]] of Object.entries(replayGarageLogos)) put(name, x, y, w, h, () => {
    c.clearRect(0, 0, w, h);
    if (!back) {
      const { wide, tall } = replayCabinLogoShapes[names[0]];
      return paintReplayLogo(c, names[0], w / 2, h / 2, Math.min(w - 4, (h - 4) * wide / tall));
    }
    c.fillStyle = back;
    c.beginPath();
    c.roundRect(2, 2, w - 4, h - 4, 12);
    c.fill();
    for (const place of replayLogoRow(names, w, h, .1)) paintReplayLogo(c, ...place);
  });
  put('flag', ...replayGarageFlag.at, (w, h) => {
    c.fillStyle = '#141d4a';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#f39838';
    for (const y of [0, h - 14]) c.fillRect(0, y, w, 14);
    for (const [name, x, y, wide] of replayGarageFlag.logos) paintReplayLogo(c, name, w * x, h * y, w * wide);
  });
}
