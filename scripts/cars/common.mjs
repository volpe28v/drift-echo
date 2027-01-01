// What the descriptions of the cars are written with.
export const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
export const radians = degrees => degrees * Math.PI / 180;

// The same thing several times round a circle, the first of them at the top.
export const every = (count, make) => Array.from({ length: count }, (_, i) => make(i * 2 * Math.PI / count + Math.PI / 2));

// The upper and the lower half of a disc, as the two lines of a band.
export const disc = (x, y, r) => [1, -1].map(s => Array.from({ length: 7 }, (_, i) => [x + Math.cos(i * Math.PI / 6) * r, y + s * Math.sin(i * Math.PI / 6) * r]));

// Headlamps that fold away are told as they stand when they are up, and lie in the bonnet turned back by that angle about `hinge`.
export const foldedAway = ([along, high], angle) => ([x, up, z]) => {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [along + c * (x - along) + s * (up - high), high - s * (x - along) + c * (up - high), z];
};
