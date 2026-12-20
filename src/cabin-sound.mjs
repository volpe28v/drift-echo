const fade = .05;

// Biquad sections from the Audio EQ Cookbook: a band around a frequency, or everything below or above it.
function equalizer(type, sampleRate, frequency, decibels, q = .71) {
  const A = 10 ** (decibels / 40), turn = 2 * Math.PI * frequency / sampleRate;
  const cos = Math.cos(turn), alpha = Math.sin(turn) / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'band') {
    [b0, b1, b2] = [1 + alpha * A, -2 * cos, 1 - alpha * A];
    [a0, a1, a2] = [1 + alpha / A, -2 * cos, 1 - alpha / A];
  } else {
    const side = type === 'low' ? 1 : -1, root = 2 * Math.sqrt(A) * alpha;
    const c = side * cos;
    b0 = A * (A + 1 - (A - 1) * c + root);
    b1 = side * 2 * A * (A - 1 - (A + 1) * c);
    b2 = A * (A + 1 - (A - 1) * c - root);
    a0 = A + 1 + (A - 1) * c + root;
    a1 = side * -2 * (A - 1 + (A + 1) * c);
    a2 = A + 1 + (A - 1) * c - root;
  }
  let z1 = 0, z2 = 0;
  return input => {
    const output = (b0 * input + z1) / a0;
    z1 = b1 * input - a1 * output + z2;
    z2 = b2 * input - a2 * output;
    return output;
  };
}

// How far inside the car the sound is, from 0 to 1, with a short fade centered on each edge of a cut.
function cabinAmount(cuts, time) {
  let amount = 0;
  for (const { start, end } of cuts) {
    const edge = Math.min(time - start, end - time) / fade + .5;
    amount = Math.max(amount, Math.min(1, edge));
  }
  return amount * amount * (3 - 2 * amount);
}

// Leave normal levels alone and round off only the peaks that would clip.
function limit(value) {
  const over = Math.abs(value) - .7;
  return over <= 0 ? value : Math.sign(value) * (.7 + .3 * Math.tanh(over / .3));
}

// Bring the motor close, as if riding in the car. Small electric motors whine at 1-2 kHz, while the
// room's hum lies below and hiss above. The 3D replay builds the same sound from these while it plays.
export const cabinTone = {
  bands: [
    { type: 'low', frequency: 500, decibels: -6 },
    { type: 'band', frequency: 1400, decibels: 7 },
    { type: 'high', frequency: 6000, decibels: -8 },
  ],
  closeness: 1.4,
  limit,
};

// Call process with consecutive blocks; it edits them in place.
export function createCabinSound(sampleRate, channelCount, cuts) {
  const channels = Array.from({ length: channelCount }, () =>
    cabinTone.bands.map(({ type, frequency, decibels }) => equalizer(type, sampleRate, frequency, decibels)));
  const { closeness } = cabinTone;
  return {
    process(blocks, time) {
      for (const [index, block] of blocks.entries()) {
        for (let i = 0; i < block.length; i++) {
          const inside = channels[index].reduce((value, filter) => filter(value), block[i]);
          const amount = cabinAmount(cuts, time + i / sampleRate);
          if (amount) block[i] += (limit(inside * closeness) - block[i]) * amount;
        }
      }
    },
  };
}
