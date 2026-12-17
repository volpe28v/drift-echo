const replayCarBeltline = .205;
// The sun stays fixed in the course so highlights travel across the body as the car turns.
const replaySun = [.42, .80, .43];

const replayCarVertexShader = `
  attribute vec3 position;
  attribute vec3 normal;
  attribute float material;
  uniform vec4 projection;
  uniform vec3 origin;
  uniform mat3 axes;
  uniform float positionScale;
  uniform vec3 center;
  uniform float mirror;
  uniform vec2 steer;
  uniform vec2 spin;
  uniform mat3 lean;
  varying vec3 at;
  varying vec3 facing;
  varying float kind;
  varying vec3 panel;
  varying float upward;
  vec3 place(vec3 p) {
    p.z *= mirror;
    p = vec3(spin.x * p.x + spin.y * p.y, spin.x * p.y - spin.y * p.x, p.z);
    return vec3(steer.x * p.x - steer.y * p.z, p.y, steer.y * p.x + steer.x * p.z);
  }
  void main() {
    const vec3 pivot = vec3(0., .05, 0.);
    at = lean * (place(position / positionScale) + center - pivot) + pivot;
    facing = lean * place(normal);
    kind = material;
    panel = position / positionScale;
    upward = normal.y;
    vec3 camera = origin + axes * at;
    gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
  }
`;

const replayCarFragmentShader = `
  precision highp float;
  uniform vec3 paint;
  uniform vec3 eye;
  uniform vec3 sun;
  uniform float ceiling;
  uniform sampler2D livery;
  uniform float liveried;
  uniform vec3 liveryReach;
  uniform vec2 liverySplit;
  uniform vec3 light;
  varying vec3 at;
  varying vec3 facing;
  varying float kind;
  varying vec3 panel;
  varying float upward;
  vec3 liveryColor() {
    float along = panel.x / liveryReach.x + .5;
    vec2 edge = vec2(.5, liverySplit.y - .5);
    float above = clamp((panel.z / liveryReach.y + .5) * liverySplit.x, edge.x, liverySplit.x - .5);
    float beside = clamp(liverySplit.x + (1. - panel.y / liveryReach.z) * (liverySplit.y - liverySplit.x), liverySplit.x + .5, edge.y);
    vec3 top = texture2D(livery, vec2(along, above / liverySplit.y)).rgb;
    vec3 side = texture2D(livery, vec2(along, beside / liverySplit.y)).rgb;
    return pow(mix(side, top, smoothstep(.45, .8, upward)), vec3(2.2));
  }
  vec3 surroundings(vec3 ray) {
    vec3 sky = mix(vec3(.62, .68, .74), vec3(.20, .30, .42), smoothstep(.0, .9, ray.y));
    vec3 ground = vec3(.17, .15, .13);
    return mix(ground, sky, smoothstep(-.12, .10, ray.y)) + vec3(.55) * smoothstep(.80, .95, dot(ray, sun));
  }
  void main() {
    if (at.y > ceiling) discard;
    vec3 view = normalize(eye - at);
    vec3 n = normalize(facing);
    if (dot(n, view) < 0.) n = -n;
    vec3 base = paint;
    float gloss = 70., shine = .55, mirrorAmount = .05, glow = 0.;
    if (kind > 6.5) { base = vec3(.50, .51, .53); gloss = 40.; shine = .7; mirrorAmount = .22; }
    else if (kind > 5.5) { base = vec3(.012); gloss = 10.; shine = .06; mirrorAmount = .0; }
    else if (kind > 4.5) { base = vec3(.50, .012, .010); mirrorAmount = .06; glow = .75; }
    else if (kind > 3.5) { base = vec3(.85, .84, .76); mirrorAmount = .10; glow = .42; }
    else if (kind > 2.5) { base = vec3(.42); shine = .1; mirrorAmount = .0; }
    else if (kind > 1.5) { base = vec3(.008, .011, .014); gloss = 160.; shine = 1.; mirrorAmount = .13; }
    else if (kind > .5) { base = vec3(.016, .017, .019); gloss = 28.; shine = .25; mirrorAmount = .025; }
    float direct = max(0., dot(n, sun));
    vec3 ambient = mix(vec3(.20, .17, .14), vec3(.50, .54, .60), n.y * .5 + .5);
    // Darken surfaces close to the ground, where the body blocks the sky.
    ambient *= mix(.45, 1., smoothstep(.02, .16, at.y));
    float fresnel = pow(1. - max(0., dot(n, view)), 5.);
    float reflection = mirrorAmount + (mirrorAmount > 0. ? .38 * fresnel : 0.);
    float highlight = shine * pow(max(0., dot(n, normalize(sun + view))), gloss) * step(.0001, direct);
    vec3 color = base * (ambient + direct * vec3(1.02, .97, .88) + glow);
    bool pictured = liveried > .5 && kind < .5;
    if (pictured) {
      // The picture already holds the light of the real course, so shade it only a little.
      color = liveryColor() * (1.1 + .45 * direct);
      reflection *= .35;
      highlight *= .25;
    }
    color += surroundings(reflect(-view, n)) * reflection + highlight;
    // Roll off bright panels so a white body keeps its shading.
    if (!pictured) color = color * (1. + color * .12) / (1. + color * .52);
    gl_FragColor = vec4(pow(min(color, vec3(1.)), vec3(1. / 2.2)) * light, 1.);
  }
`;

const replayShadowVertexShader = `
  attribute vec2 corner;
  uniform vec4 projection;
  uniform vec3 origin;
  uniform mat3 axes;
  varying vec2 at;
  void main() {
    at = corner;
    vec3 camera = origin + axes * vec3(corner.x, .002, corner.y);
    gl_Position = vec4(camera.xy * projection.xy, projection.z * camera.z + projection.w, camera.z);
  }
`;

const replayShadowFragmentShader = `
  precision highp float;
  uniform vec2 offset;
  varying vec2 at;
  float outside(vec2 p, vec2 size, float corner) {
    vec2 d = abs(p) - size + corner;
    return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - corner;
  }
  void main() {
    float contact = 1. - smoothstep(-.05, .035, outside(at, vec2(.475, .20), .07));
    float shade = 1. - smoothstep(-.07, .10, outside(at - offset, vec2(.47, .19), .09));
    gl_FragColor = vec4(0., 0., 0., 1. - (1. - .52 * contact) * (1. - .34 * shade));
  }
`;

const replaySmokeVertexShader = `
  attribute vec4 cloud;
  attribute vec4 look;
  attribute float tint;
  uniform vec4 projection;
  varying vec2 at;
  varying vec3 puff;
  varying float dusty;
  void main() {
    at = look.xy;
    puff = vec3(look.z, look.w, cloud.w);
    dusty = tint;
    vec2 corner = cloud.xy + look.xy * vec2(1., .82) * cloud.w;
    gl_Position = vec4(corner * projection.xy, projection.z * cloud.z + projection.w, cloud.z);
  }
`;

const replaySmokeFragmentShader = `
  precision highp float;
  uniform vec3 light;
  varying vec2 at;
  varying vec3 puff;
  varying float dusty;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.5); }
  float noise(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(cell), hash(cell + vec2(1., 0.)), f.x),
      mix(hash(cell + vec2(0., 1.)), hash(cell + vec2(1., 1.)), f.x), f.y);
  }
  void main() {
    float turn = puff.y * 6.28;
    vec2 p = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * at;
    vec2 place = p * 1.7 + puff.y * 37.;
    float billow = noise(place) * .6 + noise(place * 2.3) * .4;
    float edge = 1. - smoothstep(.15, 1., length(at) + (billow - .5) * .7);
    float alpha = min(1., puff.x * edge * (.7 + .6 * billow));
    // Shade the underside so white smoke still reads against a pale floor.
    float shade = clamp(.76 + .22 * at.y + .42 * (billow - .5), .45, 1.);
    vec3 color = mix(vec3(.98, .985, 1.), vec3(.86, .77, .64), dusty) * shade * light;
    gl_FragColor = vec4(color * alpha, alpha);
  }
`;

function replayPaintColor(color) {
  return color.match(/\d+/g).map(channel => (Number(channel) / 255) ** 2.2);
}

function createReplayCarProgram(gl, vertexSource, fragmentSource) {
  const program = gl.createProgram();
  for (const [type, code] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Replay car shader failed:', gl.getProgramInfoLog(program));
    return null;
  }
  return { program, at: name => gl.getUniformLocation(program, name) };
}

function createReplayCar(model) {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true });
  if (!gl || gl.isContextLost()) return null;
  const release = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  const car = createReplayCarProgram(gl, replayCarVertexShader, replayCarFragmentShader);
  const shadow = createReplayCarProgram(gl, replayShadowVertexShader, replayShadowFragmentShader);
  const smokeProgram = createReplayCarProgram(gl, replaySmokeVertexShader, replaySmokeFragmentShader);
  if (!car || !shadow || !smokeProgram) {
    release();
    return null;
  }
  const decode = text => Uint8Array.from(atob(text), letter => letter.charCodeAt(0));
  function upload(target, data) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
  }
  function createMesh({ vertices, indices }) {
    const order = decode(indices);
    return { vertices: upload(gl.ARRAY_BUFFER, decode(vertices)), indices: upload(gl.ELEMENT_ARRAY_BUFFER, order),
      count: order.length / 2 };
  }
  const body = createMesh(model.body), wheel = createMesh(model.wheel);
  const ground = upload(gl.ARRAY_BUFFER, new Float32Array([-.75, -.5, .75, -.5, -.75, .5, .75, .5]));
  const smokeVertices = gl.createBuffer();
  const livery = gl.createTexture();
  let liveried = false;
  const { front, rear } = model.axles;
  const wheels = [[front, 1], [front, -1], [rear, 1], [rear, -1]];
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function attribute(program, name, size, type, normalized, stride, offset) {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, type, normalized, stride, offset);
  }
  function drawMesh(mesh, center, mirror, steer, spin) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
    attribute(car.program, 'position', 3, gl.SHORT, false, 10, 0);
    attribute(car.program, 'normal', 3, gl.BYTE, true, 10, 6);
    attribute(car.program, 'material', 1, gl.UNSIGNED_BYTE, false, 10, 9);
    gl.uniform3fv(car.at('center'), center);
    gl.uniform1f(car.at('mirror'), mirror);
    gl.uniform2f(car.at('steer'), Math.cos(steer), Math.sin(steer));
    gl.uniform2f(car.at('spin'), Math.cos(spin), Math.sin(spin));
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
  }

  function drawSmoke(smoke, projection, light) {
    if (!smoke.length) return;
    const data = [];
    for (const { x, y, z, size, alpha, seed, dust } of smoke) {
      const corner = (u, v) => data.push(x, y, z, size, u, v, alpha, seed, dust);
      corner(-1, -1); corner(1, -1); corner(1, 1);
      corner(-1, -1); corner(1, 1); corner(-1, 1);
    }
    gl.useProgram(smokeProgram.program);
    gl.uniform4fv(smokeProgram.at('projection'), projection);
    gl.uniform3fv(smokeProgram.at('light'), light);
    gl.bindBuffer(gl.ARRAY_BUFFER, smokeVertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    attribute(smokeProgram.program, 'cloud', 4, gl.FLOAT, false, 36, 0);
    attribute(smokeProgram.program, 'look', 4, gl.FLOAT, false, 36, 16);
    attribute(smokeProgram.program, 'tint', 1, gl.FLOAT, false, 36, 32);
    // The car hides smoke behind it, while overlapping clouds blend with each other.
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, smoke.length * 6);
    gl.depthMask(true);
  }

  return {
    // Pass null to return to the plain paint.
    setLivery(image) {
      liveried = Boolean(image);
      if (!image || gl.isContextLost()) return;
      gl.bindTexture(gl.TEXTURE_2D, livery);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, image.pixels);
      for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
      for (const size of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, size, gl.LINEAR);
    },
    paint(ctx, carPoint, { focal, near, reach, heading, paint, steer, distance, open, hidden, roll, pitch, smoke, light }) {
      if (gl.isContextLost()) return false;
      if (hidden && !smoke.length) return true;
      const { width, height } = ctx.canvas;
      // Overlapping clouds are the slowest part to draw. On their own they are soft enough for half the size.
      const detail = hidden ? .5 : 1;
      const w = Math.ceil(width * detail), h = Math.ceil(height * detail);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const origin = carPoint([0, 0, 0]);
      const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(axis => carPoint(axis).map((value, i) => value - origin[i]));
      // Light the car in its own coordinates, where the panels and their normals stay fixed.
      const eye = axes.map(axis => -axis.reduce((sum, value, i) => sum + value * origin[i], 0) /
        axis.reduce((sum, value) => sum + value * value, 0));
      const cos = Math.cos(heading), sin = Math.sin(heading);
      const length = Math.hypot(...replaySun);
      const sun = [cos * replaySun[0] + sin * replaySun[2], replaySun[1], cos * replaySun[2] - sin * replaySun[0]]
        .map(value => value / length);
      const far = reach * 2;
      const projection = [2 * focal / width, 2 * focal / height, (far + near) / (far - near), -2 * far * near / (far - near)];

      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      for (const { program, at } of [shadow, car]) {
        gl.useProgram(program);
        gl.uniform4fv(at('projection'), projection);
        gl.uniform3fv(at('origin'), origin);
        gl.uniformMatrix3fv(at('axes'), false, axes.flat());
      }

      if (hidden) {
        drawSmoke(smoke, projection, light);
        ctx.drawImage(canvas, 0, 0, width, height);
        return true;
      }

      gl.useProgram(shadow.program);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER, ground);
      attribute(shadow.program, 'corner', 2, gl.FLOAT, false, 8, 0);
      gl.uniform2f(shadow.at('offset'), -sun[0] * .13, -sun[2] * .13);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.depthMask(true);

      gl.useProgram(car.program);
      gl.uniform1f(car.at('positionScale'), model.positionScale);
      gl.uniform3fv(car.at('eye'), eye);
      gl.uniform3fv(car.at('sun'), sun);
      gl.uniform3fv(car.at('light'), light);
      gl.uniform3fv(car.at('paint'), replayPaintColor(paint));
      gl.uniform1i(car.at('livery'), 0);
      gl.uniform1f(car.at('liveried'), liveried ? 1 : 0);
      gl.uniform3f(car.at('liveryReach'), liveryReach.along, liveryReach.across, liveryReach.up);
      gl.uniform2f(car.at('liverySplit'), liveryTop.height, liveryTop.height + liverySide.height);
      gl.uniform1f(car.at('ceiling'), open ? model.beltline ?? replayCarBeltline : 2);
      const rollCos = Math.cos(roll), rollSin = Math.sin(roll), pitchCos = Math.cos(pitch), pitchSin = Math.sin(pitch);
      gl.uniformMatrix3fv(car.at('lean'), false, [pitchCos, rollCos * pitchSin, -rollSin * pitchSin,
        -pitchSin, rollCos * pitchCos, -rollSin * pitchCos, 0, rollSin, rollCos]);
      drawMesh(body, [0, 0, 0], 1, 0, 0);
      // The wheels stay flat on the ground.
      gl.uniformMatrix3fv(car.at('lean'), false, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      const spin = distance / model.wheelRadius % (2 * Math.PI);
      for (const [along, side] of wheels) {
        drawMesh(wheel, [along, model.wheelRadius, side * model.track], side, along === front ? steer : 0, spin);
      }
      drawSmoke(smoke, projection, light);
      ctx.drawImage(canvas, 0, 0);
      return true;
    },
    dispose: release,
  };
}
