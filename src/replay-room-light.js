// The light in a room that stands still: worked out once for every place that is asked for, with the shadows that the
// furniture throws and the shade in corners, so that a picture of the room costs a phone no lamps at all.

// Whether anything stands between a place and a lamp. Blocks are boxes [left, low, far, right, high, close], and `used`
// says which of them count.
function replayRoomBlocked(x, y, z, toX, toY, toZ, blocks, used = null) {
  // A way that runs along an axis is given the least slant, so that nothing is divided by nothing.
  const dx = toX - x || 1e-9, dy = toY - y || 1e-9, dz = toZ - z || 1e-9;
  for (let i = 0; i < blocks.length; i++) {
    if (used && !used[i]) continue;
    const b = blocks[i], x0 = (b[0] - x) / dx, x1 = (b[3] - x) / dx, y0 = (b[1] - y) / dy, y1 = (b[4] - y) / dy, z0 = (b[2] - z) / dz, z1 = (b[5] - z) / dz;
    const enter = Math.max(0, Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), leave = Math.min(1, Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
    if (enter < leave) return true;
  }
  return false;
}

// `lamps` hang at a point: { at, aim, power, cone, color, size }, with a cone below nothing for one that shines all round.
// `lines` are tubes of light: { from, to, power, color }. `soften` keeps a lamp from burning out what is right before it.
// Returns what tells the light that falls on a place from the side its normal points to. `solid` tells that a place
// inside a block is dark, as the floor is under a cupboard. The corners of the furniture itself lie inside its own
// block and are not. It is asked for tens of thousands of places while the garage opens, so it makes nothing anew.
function createReplayRoomLight({ lamps = [], lines = [], blocks = [], sky, ground, soften = 1, bounds = null, corner = 1.6 }) {
  const edge = .1, least = .003, used = new Uint8Array(blocks.length);
  const reaches = blocks.map(b => Math.min(3.2, .5 + 1.1 * Math.max(b[3] - b[0], b[5] - b[2])));
  // Four places on a lamp, so that its shadows have soft edges.
  const spots = [[.7, .3, .1], [-.4, -.2, .7], [-.5, .4, -.6], [.3, -.4, -.5]];
  const tubes = lines.map(line => { const along = line.to.map((value, k) => value - line.from[k]), long = Math.hypot(...along); return { ...line, long, along: along.map(value => value / long) }; });
  return ([x, y, z], [nx, ny, nz], solid = false) => {
    let open = 1;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (solid && x > b[0] && y >= b[1] && z > b[2] && x < b[3] && y < b[4] && z < b[5]) return [0, 0, 0];
      used[i] = x > b[0] - edge && y > b[1] - edge && z > b[2] - edge && x < b[3] + edge && y < b[4] + edge && z < b[5] + edge ? 0 : 1;
      if (!used[i]) continue;
      // How much of the room a place still sees past what stands close to it.
      const dx = Math.max(b[0], Math.min(b[3], x)) - x, dy = Math.max(b[1], Math.min(b[4], y)) - y, dz = Math.max(b[2], Math.min(b[5], z)) - z;
      const away = Math.sqrt(dx * dx + dy * dy + dz * dz), reach = reaches[i];
      if (away >= reach) continue;
      const toward = away < .02 ? .5 : Math.max(0, (dx * nx + dy * ny + dz * nz) / away * .55 + .45);
      open *= 1 - .8 * toward * (1 - away / reach) ** 2;
    }
    if (bounds) {
      // Corners of the room are dim. The wall a place lies on does not shade it.
      const dim = (value, normal, low, high) => Math.abs(normal) < .7
        ? (1 - .42 * Math.max(0, 1 - Math.abs(value - low) / corner) ** 2) * (1 - .42 * Math.max(0, 1 - Math.abs(value - high) / corner) ** 2) : 1;
      open *= dim(x, nx, bounds[0], bounds[3]) * dim(y, ny, bounds[1], bounds[4]) * dim(z, nz, bounds[2], bounds[5]);
    }
    const up = ny * .5 + .5, near = .55 + .45 * open, sx = x + nx * .03, sy = y + ny * .03, sz = z + nz * .03;
    let red = (ground[0] + (sky[0] - ground[0]) * up) * open, green = (ground[1] + (sky[1] - ground[1]) * up) * open, blue = (ground[2] + (sky[2] - ground[2]) * up) * open;
    for (const { at, aim, power, cone, color, size = 1 } of lamps) {
      let wx = at[0] - x, wy = at[1] - y, wz = at[2] - z;
      const far = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1e-6;
      wx /= far; wy /= far; wz /= far;
      const turned = cone < 0 ? 1 : Math.max(0, Math.min(1, (-(wx * aim[0] + wy * aim[1] + wz * aim[2]) - cone + .25) / .38));
      let share = power / (soften + far * far) * turned * turned * (3 - 2 * turned) * (Math.max(0, wx * nx + wy * ny + wz * nz) * .88 + .12 * open) * near;
      if (share < least) continue;
      let seen = 0;
      for (const spot of spots) if (!replayRoomBlocked(sx, sy, sz, at[0] + spot[0] * size, at[1] + spot[1] * size, at[2] + spot[2] * size, blocks, used)) seen++;
      share *= seen / spots.length;
      red += share * color[0]; green += share * color[1]; blue += share * color[2];
    }
    for (const { from, along, long, power, color } of tubes) {
      const reach = (x - from[0]) * along[0] + (y - from[1]) * along[1] + (z - from[2]) * along[2], middle = Math.max(0, Math.min(long, reach));
      const far = Math.max(.02, Math.hypot(from[0] + along[0] * middle - x, from[1] + along[1] * middle - y, from[2] + along[2] * middle - z));
      // A long tube fades slowly, by how wide it stands in view.
      const wide = (Math.atan((long - reach) / far) + Math.atan(reach / far)) / Math.PI, rough = power * Math.max(0, wide) / (.55 + far) * near;
      if (rough < least) continue;
      let share = 0;
      for (const step of [0, -.7, .7]) {
        const on = Math.max(0, Math.min(long, middle + far * step)), px = from[0] + along[0] * on, py = from[1] + along[1] * on, pz = from[2] + along[2] * on;
        if (replayRoomBlocked(sx, sy, sz, px, py, pz, blocks, used)) continue;
        const wx = px - x, wy = py - y, wz = pz - z, size = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1;
        share += (Math.max(0, (wx * nx + wy * ny + wz * nz) / size) * .88 + .12 * open) / 3;
      }
      red += rough * share * color[0]; green += rough * share * color[1]; blue += rough * share * color[2];
    }
    return [red, green, blue];
  };
}

// Light as a byte: finer steps in the dark, where the eye sees them, and room for four times what paper white gives back.
function packReplayRoomLight(value) {
  return Math.round(255 * Math.min(1, Math.sqrt(Math.max(0, value)) / 2));
}
