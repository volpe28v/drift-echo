const cell = .002;
// What is seen of a car straight from one side: the kind of the nearest face in each cell, by how far across and how high it is.
const sides = { front: ([x, y, z]) => [z, y, x], back: ([x, y, z]) => [z, y, -x], right: ([x, y, z]) => [x, y, z], left: ([x, y, z]) => [x, y, -z], top: ([x, y, z]) => [x, z, y] };
export function seenFrom(readLiveryMesh, model, side) {
  const cells = new Map();
  for (const { kind, corners } of readLiveryMesh(model)) {
    const [a, b, c] = Array.from(corners, sides[side]), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-10) continue;
    const range = axis => [Math.ceil(Math.min(a[axis], b[axis], c[axis]) / cell), Math.floor(Math.max(a[axis], b[axis], c[axis]) / cell)];
    const [[x0, x1], [y0, y1]] = [range(0), range(1)];
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      const [x, y] = [i * cell, j * cell], v = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area, w = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
      if (v < 0 || w < 0 || v + w > 1) continue;
      const near = a[2] + (b[2] - a[2]) * v + (c[2] - a[2]) * w, key = i + ',' + j;
      if (!(cells.get(key)?.near >= near)) cells.set(key, { x, y, near, kind });
    }
  }
  return [...cells.values()];
}
// How many separate patches the cells of a kind make.
export const patches = cells => {
  const left = new Set(cells.map(({ x, y }) => Math.round(x / cell) + ',' + Math.round(y / cell)));
  let count = 0;
  for (const first of left) {
    count++;
    const queue = [first];
    left.delete(first);
    while (queue.length) {
      const [i, j] = queue.pop().split(',').map(Number);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (left.delete((i + a) + ',' + (j + b))) queue.push((i + a) + ',' + (j + b));
    }
  }
  return count;
};
