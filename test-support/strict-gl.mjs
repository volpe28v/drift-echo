// A stand-in for WebGL that notices what the real one lets pass without a word: a value for a name that no shader has, a
// value that is not a number, a picture read from an empty place or from the place of another, and corners that were sent
// and never drawn. It does not compile shaders: a mistake in the writing of one shows in a browser alone.
export function createStrictGl() {
  const sent = new Map(), drawn = new Set(), asked = new Set(), known = new Set(), notes = new Set(), places = {};
  let place = 0, program = null, corners = null, order = null;
  const plain = name => name.replace(/\[.*/, ''), without = source => source.replace(/\/\/.*$/gm, '');
  const uniformsOf = source => [...without(source).matchAll(/\buniform\s+(?:(?:lowp|mediump|highp)\s+)?(\w+)\s+([^;]+);/g)]
    .flatMap(([, type, names]) => names.split(',').map(name => [plain(name.trim()), type]));
  // A picture that a shader declares and does not use is taken out by the real one, and needs no place.
  const used = (source, name) => [...without(source).matchAll(new RegExp(`\\b${name}\\b`, 'g'))].length > 1;
  function check() {
    const readers = {};
    for (const [name, type] of Object.entries(program.uniforms)) {
      if (type !== 'sampler2D' || !used(program.source, name)) continue;
      const at = program.values[name] ?? 0;
      if (!places[at]) notes.add(`${name} reads the empty place ${at}`);
      if (readers[at]) notes.add(`${readers[at]} and ${name} read the place ${at}`);
      readers[at] = name;
    }
  }
  function send(kind) {
    const buffer = kind === 'ELEMENT_ARRAY_BUFFER' ? order : corners;
    if (!sent.has(buffer)) sent.set(buffer, new Error().stack.split('\n').slice(3, 6).map(line => line.trim()).join(' < '));
  }
  const own = {
    drawingBufferWidth: 960, drawingBufferHeight: 540,
    isContextLost: () => false, getExtension: () => ({ loseContext() {} }), getParameter: () => 4096, getProgramParameter: () => true, getShaderParameter: () => true,
    checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE',
    createProgram: () => ({ source: '', uniforms: {}, values: {} }), createShader: () => ({}), createBuffer: () => ({}), createTexture: () => ({}),
    shaderSource(shader, source) { shader.source = source; },
    attachShader(owner, shader) { owner.source += `${shader.source}\n`; },
    linkProgram(owner) { owner.uniforms = Object.fromEntries(uniformsOf(owner.source)); for (const name in owner.uniforms) known.add(name); },
    useProgram(next) { program = next; },
    getUniformLocation(owner, name) { asked.add(plain(name)); return Object.hasOwn(owner.uniforms, plain(name)) ? { owner, name: plain(name) } : null; },
    getAttribLocation: (owner, name) => new RegExp(`\\battribute[^;]*\\b${name}\\b`).test(owner.source) ? 1 : -1,
    enableVertexAttribArray(at) { if (at < 0) notes.add('corners are told to a name that is not there'); },
    activeTexture(name) { place = Number(String(name).replace('TEXTURE', '')); },
    bindTexture(_, picture) { places[place] = picture; },
    bindBuffer(kind, buffer) { if (kind === 'ELEMENT_ARRAY_BUFFER') order = buffer; else corners = buffer; },
    // A size alone keeps room for corners that may come later.
    bufferData(kind, data) { if (typeof data !== 'number') send(kind); },
    bufferSubData: send,
    drawArrays() { check(); drawn.add(corners); },
    drawElements() { check(); drawn.add(corners); drawn.add(order); },
  };
  for (const kind of ['1i', '1f', '2f', '3f', '4f', '1fv', '2fv', '3fv', '4fv', 'Matrix3fv', 'Matrix4fv']) own[`uniform${kind}`] = (at, ...values) => {
    if (!at) return;
    if (at.owner !== program) notes.add(`${at.name} is set while another shader is in use`);
    at.owner.values[at.name] = values[0];
    if (values.flatMap(value => typeof value === 'object' ? [...value] : [value]).some(value => typeof value !== 'boolean' && !Number.isFinite(value))) notes.add(`${at.name} is given what is no number`);
  };
  const gl = new Proxy(own, { get: (_, name) => name in own ? own[name] : /^[A-Z0-9_]+$/.test(String(name)) ? name : () => ({}) });
  // Shaders of one surface share how they are set, so that a name is at fault only where none of them has it.
  return { gl, shaders: () => known.size, faults: () => [...notes, ...[...asked].filter(name => !known.has(name)).map(name => `no shader has ${name}`),
    ...[...sent].filter(([buffer]) => !drawn.has(buffer)).map(([, from]) => `sent and never drawn: ${from}`)] };
}
