import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canReadPlanes, rgbaFromPlanes } from '../src/frame-pixels.mjs';

// A stored picture of four colored quarters, as a decoder hands it over: rows padded, and color at half the size.
const width = 8, height = 4;
const quarters = { topLeft: [235, 128, 128], topRight: [63, 102, 240], bottomLeft: [32, 240, 118], bottomRight: [16, 128, 128] };
const shown = { topLeft: [255, 255, 255], topRight: [255, 0, 0], bottomLeft: [0, 0, 255], bottomRight: [0, 0, 0] };
const quarterAt = (x, y, across, down) => quarters[(y < down / 2 ? 'top' : 'bottom') + (x < across / 2 ? 'Left' : 'Right')];

function stored(format) {
  const lumaStride = 12, chromaStride = format === 'NV12' ? 10 : 6, start = 5;
  const chromaRows = height / 2, planes = format === 'NV12' ? 1 : 2;
  const data = new Uint8Array(start + lumaStride * height + chromaStride * chromaRows * planes).fill(77);
  const layout = [{ offset: start, stride: lumaStride }, { offset: start + lumaStride * height, stride: chromaStride }];
  if (format === 'I420') layout.push({ offset: layout[1].offset + chromaStride * chromaRows, stride: chromaStride });
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[start + y * lumaStride + x] = quarterAt(x, y, width, height)[0];
  for (let y = 0; y < chromaRows; y++) {
    for (let x = 0; x < width / 2; x++) {
      const [, u, v] = quarterAt(x, y, width / 2, chromaRows);
      if (format === 'NV12') data.set([u, v], layout[1].offset + y * chromaStride + x * 2);
      else {
        data[layout[1].offset + y * chromaStride + x] = u;
        data[layout[2].offset + y * chromaStride + x] = v;
      }
    }
  }
  return { data, layout };
}

const corners = (pixels, across, down) => Object.fromEntries(
  [['topLeft', 0, 0], ['topRight', across - 1, 0], ['bottomLeft', 0, down - 1], ['bottomRight', across - 1, down - 1]]
    .map(([name, x, y]) => [name, Array.from(pixels.slice((y * across + x) * 4, (y * across + x) * 4 + 4))]));
const close = (actual, [r, g, b]) => [r, g, b, 255].every((value, i) => Math.abs(actual[i] - value) <= 3);

test('a decoded frame becomes a small picture in its colors, upright whichever way the phone was held', () => {
  // Turned clockwise, each stored quarter lands on the next corner around.
  const turns = {
    0: { topLeft: 'topLeft', topRight: 'topRight', bottomLeft: 'bottomLeft', bottomRight: 'bottomRight' },
    90: { topLeft: 'bottomLeft', topRight: 'topLeft', bottomLeft: 'bottomRight', bottomRight: 'topRight' },
    180: { topLeft: 'bottomRight', topRight: 'bottomLeft', bottomLeft: 'topRight', bottomRight: 'topLeft' },
    270: { topLeft: 'topRight', topRight: 'bottomRight', bottomLeft: 'topLeft', bottomRight: 'bottomLeft' },
  };
  for (const format of ['NV12', 'I420']) {
    assert.equal(canReadPlanes(format), true);
    const { data, layout } = stored(format);
    for (const [rotation, places] of Object.entries(turns)) {
      const turned = rotation === '90' || rotation === '270';
      const across = turned ? 2 : 4, down = turned ? 4 : 2;
      const pixels = rgbaFromPlanes(data, layout, format, width, height, Number(rotation), across, down);
      assert.equal(pixels.length, across * down * 4);
      for (const [corner, from] of Object.entries(places)) {
        assert.ok(close(corners(pixels, across, down)[corner], shown[from]), `${format} ${rotation} ${corner}: ${corners(pixels, across, down)[corner]}`);
      }
    }
  }
  assert.equal(canReadPlanes('RGBA'), false);
  assert.equal(canReadPlanes(null), false);
});

test('full range and standard definition color are read as such', () => {
  const data = new Uint8Array([255, 255, 255, 255, 128, 128]), layout = [{ offset: 0, stride: 2 }, { offset: 4, stride: 2 }];
  assert.deepEqual(Array.from(rgbaFromPlanes(data, layout, 'NV12', 2, 2, 0, 1, 1, { fullRange: true })), [255, 255, 255, 255]);
  const red = new Uint8Array([81, 81, 81, 81, 90, 240]);
  assert.ok(close(rgbaFromPlanes(red, layout, 'NV12', 2, 2, 0, 1, 1, { matrix: 'smpte170m' }), [255, 0, 0]));
  assert.ok(!close(rgbaFromPlanes(red, layout, 'NV12', 2, 2, 0, 1, 1, { matrix: 'bt709' }), [255, 0, 0]));
});
