// On a phone, reading a frame back out of a canvas costs several times more than decoding it.
// The decoder's own picture can be copied out quickly, so the small picture the tracking needs is made from that here.

const tablesByShape = new Map();

// Each output pixel reads two columns and two rows of brightness and one color sample. A quarter turn swaps which
// of the output's axes walks along the stored rows, so both axes are kept as offsets that are simply added.
function sampleTables(width, height, rotation, outWidth, outHeight, lumaStride, chromaStride, chromaStep) {
  const key = [width, height, rotation, outWidth, outHeight, lumaStride, chromaStride, chromaStep].join();
  let tables = tablesByShape.get(key);
  if (tables) return tables;
  const turned = rotation === 90 || rotation === 270;
  const along = (count, size, flipped, lumaScale, chromaScale) => {
    const first = new Int32Array(count), second = new Int32Array(count), chroma = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      const at = position => {
        const index = Math.max(0, Math.min(size - 1, Math.floor((i + position) / count * size)));
        return flipped ? size - 1 - index : index;
      };
      first[i] = at(.25) * lumaScale;
      second[i] = at(.75) * lumaScale;
      chroma[i] = (at(.5) >> 1) * chromaScale;
    }
    return { first, second, chroma };
  };
  // Clockwise turns: the output's x runs along the stored rows (0, 180) or up and down the stored columns (90, 270).
  const columns = turned
    ? along(outWidth, height, rotation === 90, lumaStride, chromaStride)
    : along(outWidth, width, rotation === 180, 1, chromaStep);
  const rows = turned
    ? along(outHeight, width, rotation === 270, 1, chromaStep)
    : along(outHeight, height, rotation === 180, lumaStride, chromaStride);
  tables = { columns, rows };
  if (tablesByShape.size > 8) tablesByShape.clear();
  tablesByShape.set(key, tables);
  return tables;
}

export function canReadPlanes(format) {
  return format === 'NV12' || format === 'I420';
}

// data holds the planes as VideoFrame.copyTo() lays them out; width and height are those of the stored picture.
export function rgbaFromPlanes(data, layout, format, width, height, rotation, outWidth, outHeight, colorSpace = {}) {
  const interleaved = format === 'NV12';
  const [luma, chromaU, chromaV = chromaU] = layout;
  const { columns, rows } = sampleTables(width, height, rotation, outWidth, outHeight, luma.stride, chromaU.stride,
    interleaved ? 2 : 1);
  const standard = colorSpace.matrix === 'smpte170m' || colorSpace.matrix === 'bt470bg';
  const full = colorSpace.fullRange === true;
  const gain = full ? 1 : 255 / 219, chromaGain = full ? 1 : 255 / 224, black = full ? 0 : 16;
  const redV = (standard ? 1.402 : 1.5748) * chromaGain, blueU = (standard ? 1.772 : 1.8556) * chromaGain;
  const greenU = (standard ? .344136 : .187324) * chromaGain, greenV = (standard ? .714136 : .468124) * chromaGain;
  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  const lumaAt = luma.offset, uAt = chromaU.offset, vAt = interleaved ? chromaU.offset + 1 : chromaV.offset;
  let o = 0;
  for (let y = 0; y < outHeight; y++) {
    const rowA = lumaAt + rows.first[y], rowB = lumaAt + rows.second[y], rowChroma = rows.chroma[y];
    for (let x = 0; x < outWidth; x++) {
      const a = columns.first[x], b = columns.second[x], c = rowChroma + columns.chroma[x];
      const light = ((data[rowA + a] + data[rowA + b] + data[rowB + a] + data[rowB + b]) / 4 - black) * gain;
      const u = data[uAt + c] - 128, v = data[vAt + c] - 128;
      out[o] = light + redV * v;
      out[o + 1] = light - greenU * u - greenV * v;
      out[o + 2] = light + blueU * u;
      out[o + 3] = 255;
      o += 4;
    }
  }
  return out;
}
