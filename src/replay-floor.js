function buildReplayFloorTexture(course, background) {
  if (!(background?.scale > 0) || !background.p || background.p.length !== background.W * background.H * 4) return null;
  const { path, origin, carLength, projection } = course;
  let left = Infinity, right = -Infinity, front = Infinity, back = -Infinity;
  for (const segment of path) {
    for (const point of segment) {
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      front = Math.min(front, point.z);
      back = Math.max(back, point.z);
    }
  }
  if (!Number.isFinite(left + right + front + back)) return null;
  const margin = 3;
  left -= margin;
  right += margin;
  front -= margin;
  back += margin;
  const width = right - left, depth = back - front;
  const density = Math.min(100, 768 / Math.max(width, depth));
  const w = Math.max(2, Math.ceil(width * density)), h = Math.max(2, Math.ceil(depth * density));
  const pixels = new Uint8Array(w * h * 4);
  let covered = false;
  for (let row = 0; row < h; row++) {
    const y = origin.y + (front + (row + .5) / h * depth) * carLength;
    for (let col = 0; col < w; col++) {
      const x = origin.x + (left + (col + .5) / w * width) * carLength;
      const point = projection ? projection.toImage(x, y) : { x, y };
      if (!point) continue;
      const u = point.x * background.scale, v = point.y * background.scale;
      if (u < 0 || v < 0 || u >= background.W - 1 || v >= background.H - 1) continue;
      const i = Math.floor(u), j = Math.floor(v);
      const dx = u - i, dy = v - j;
      const top = (j * background.W + i) * 4, bottom = top + background.W * 4;
      const target = (row * w + col) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const a = background.p[top + channel], b = background.p[bottom + channel];
        pixels[target + channel] = Math.round((a + (background.p[top + 4 + channel] - a) * dx) * (1 - dy) +
          (b + (background.p[bottom + 4 + channel] - b) * dx) * dy);
      }
      const edge = Math.min(u, v, background.W - 1 - u, background.H - 1 - v, col, row, w - 1 - col, h - 1 - row);
      pixels[target + 3] = Math.round(255 * Math.min(1, edge / 8));
      covered ||= pixels[target + 3] > 0;
    }
  }
  return covered ? { pixels, w, h, corners: [[left, front], [right, front], [left, back], [right, back]] } : null;
}

// Tells where the filmed floor can be seen. Its picture ends where the camera did not look, which is a different
// shape in every video, and fades out along its rim.
function replayFloorCover({ pixels, w, h, corners: [[left, front], , , [right, back]] }) {
  const shown = new Uint8Array(w * h);
  for (let i = 0; i < shown.length; i++) shown[i] = pixels[i * 4 + 3] > 24 ? 1 : 0;
  return (x, z) => {
    const col = Math.floor((x - left) / (right - left) * w), row = Math.floor((z - front) / (back - front) * h);
    return col >= 0 && row >= 0 && col < w && row < h && shown[row * w + col] === 1;
  };
}

function createReplayFloor(course, background) {
  if (!background?.p) return null;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false });
  if (!gl || gl.isContextLost()) return null;
  const program = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, `
      attribute vec3 camera;
      attribute vec2 uv;
      uniform vec4 projection;
      varying vec2 textureUV;
      void main() {
        gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
        textureUV = uv;
      }
    `],
    [gl.FRAGMENT_SHADER, `
      precision mediump float;
      uniform sampler2D floorImage;
      varying vec2 textureUV;
      void main() {
        vec4 color = texture2D(floorImage, textureUV);
        gl_FragColor = vec4(color.rgb * color.a, color.a);
      }
    `],
  ].map(([type, code]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);
  for (const shader of shaders) gl.deleteShader(shader);
  const image = gl.getProgramParameter(program, gl.LINK_STATUS) ? buildReplayFloorTexture(course, background) : null;
  if (!image) {
    gl.deleteProgram(program);
    return null;
  }

  const texture = gl.createTexture(), buffer = gl.createBuffer();
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, image.w, image.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, image.pixels);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const vertices = new Float32Array(20);
  gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
  for (const [attribute, size, offset] of [['camera', 3, 0], ['uv', 2, 12]]) {
    const location = gl.getAttribLocation(program, attribute);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 20, offset);
    gl.enableVertexAttribArray(location);
  }
  const projection = gl.getUniformLocation(program, 'projection');
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE);
  const { corners } = image;
  return {
    covers: replayFloorCover(image),
    // The picture itself, for a place that lays it on a floor of its own.
    image,
    // Average the cameras here, so that a blurred frame still costs one copy into the 2D canvas.
    paint(ctx, cameras, focal, near, reach) {
      if (gl.isContextLost()) return false;
      const { width, height } = ctx.canvas;
      // A small picture, as the mirror in the cockpit or the monitor in the garage has, uses a corner of what is there: made
      // anew for it and back again many times a second, the canvas would cost far more than what is drawn.
      if (height > 160 ? canvas.width !== width || canvas.height !== height : canvas.width < width || canvas.height < height) {
        canvas.width = width;
        canvas.height = height;
      }
      const far = reach * 2;
      gl.viewport(0, canvas.height - height, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(projection, 2 * focal / width, 2 * focal / height, (far + near) / (far - near), -2 * far * near / (far - near));
      gl.blendColor(0, 0, 0, 1 / cameras.length);
      for (const camera of cameras) {
        for (const [i, [x, z]] of corners.entries()) {
          vertices.set(camera(x, 0, z), i * 5);
          vertices[i * 5 + 3] = i % 2;
          vertices[i * 5 + 4] = Math.floor(i / 2);
        }
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      ctx.drawImage(canvas, 0, 0);
      return true;
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

// Surround the floor with an out-of-focus strip in the video's own colors. Mirroring it hides the seam.
function createReplayBackdrop(background) {
  const photo = document.createElement('canvas');
  photo.width = background.W;
  photo.height = background.H;
  const photoContext = photo.getContext('2d');
  const image = photoContext.createImageData(background.W, background.H);
  image.data.set(background.p);
  photoContext.putImageData(image, 0, 0);
  const strip = document.createElement('canvas');
  strip.width = 32;
  strip.height = 8;
  const ctx = strip.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(photo, 0, 0, 16, 8);
  ctx.translate(32, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(photo, 0, 0, 16, 8);
  photo.width = photo.height = 0;

  const total = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < background.p.length; i += 64) {
    for (let channel = 0; channel < 3; channel++) total[channel] += background.p[i + channel];
    count++;
  }
  // The ground is one flat color, the video's average, so it reads as a plain floor around the course.
  return { strip, groundColor: total.map(value => Math.round(value / count)).join(', ') };
}
