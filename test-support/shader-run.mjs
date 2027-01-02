// Works out a function of a fragment shader for one place of a picture, from the writing of the shader itself, without a
// graphics card. Only what the functions under test use is known here, and anything else is refused: numbers, booleans and
// vectors, `if`, `return`, and functions of the shader. `given` are the uniforms and varyings by name, and under the name
// of each picture a function that tells its color at a place.
const wide = { vec2: 2, vec3: 3, vec4: 4 }, parts = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const each = (make, ...values) => {
  const long = values.find(Array.isArray);
  return long ? long.map((_, i) => make(...values.map(value => Array.isArray(value) ? value[i] : value))) : make(...values);
};
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
const built = {
  abs: x => each(Math.abs, x), pow: (x, y) => each(Math.pow, x, y), min: (x, y) => each(Math.min, x, y), max: (x, y) => each(Math.max, x, y),
  clamp: (...all) => each(clamp, ...all), mix: (...all) => each((a, b, t) => a * (1 - t) + b * t, ...all),
  smoothstep: (...all) => each((a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, ...all),
  normalize: x => x.map(value => value / Math.hypot(...x)), texture2D: (picture, at) => picture(...at),
};
const order = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/']];
const count = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b };
const compare = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b };

export function readShader(source) {
  const words = source.replace(/\/\/.*$/gm, '').match(/\d+\.?\d*|\.\d+|\w+|[|&=!<>+\-*/]=|\|\||&&|\S/g), types = /^(float|bool|int|vec[234])$/;
  const functions = {}, shared = [];
  let at = 0;
  const next = word => {
    if (word && words[at] !== word) throw new Error(`the shader has ${words.slice(at, at + 8).join(' ')} in place of ${word}`);
    return words[at++];
  };
  const has = word => words[at] === word && Boolean(++at);
  function list(end, read) {
    const all = [];
    if (!has(end)) { do all.push(read()); while (has(',')); next(end); }
    return all;
  }
  // Each part is read into a function that works it out from the names known there.
  function single() {
    if (has('-')) { const value = single(); return names => each(x => -x, value(names)); }
    if (has('!')) { const value = single(); return names => !value(names); }
    const word = next();
    let value;
    if (word === '(') { value = expression(); next(')'); }
    else if (/^[\d.]/.test(word)) value = () => Number(word);
    else if (has('(')) { const inputs = list(')', expression); value = names => call(word, inputs.map(input => input(names)), names); }
    else value = names => { if (!(word in names)) throw new Error(`nothing is known of ${word}`); return names[word]; };
    while (has('.')) {
      const from = value, picked = [...next()].map(letter => parts[letter]);
      value = names => { const all = from(names); return picked.length === 1 ? all[picked[0]] : picked.map(part => all[part]); };
    }
    return value;
  }
  function pair(level = 0) {
    if (level === order.length) return single();
    let left = pair(level + 1);
    while (order[level].includes(words[at])) {
      const sign = next(), a = left, b = pair(level + 1);
      left = sign === '||' ? names => a(names) || b(names) : sign === '&&' ? names => a(names) && b(names)
        : names => sign in compare ? compare[sign](a(names), b(names)) : each(count[sign], a(names), b(names));
    }
    return left;
  }
  function expression() {
    const value = pair();
    if (!has('?')) return value;
    const yes = expression();
    next(':');
    const no = expression();
    return names => value(names) ? yes(names) : no(names);
  }
  // A statement gives back a list with the result once the function is at its end.
  function statement() {
    if (has('{')) {
      const all = [];
      while (!has('}')) all.push(statement());
      return names => { const own = Object.create(names); for (const one of all) { const done = one(own); if (done) return done; } };
    }
    if (has('if')) {
      next('(');
      const asked = expression();
      next(')');
      const yes = statement(), no = has('else') ? statement() : () => undefined;
      return names => asked(names) ? yes(names) : no(names);
    }
    if (has('return')) { const value = expression(); next(';'); return names => [value(names)]; }
    has('const');
    if (types.test(words[at])) {
      next();
      const made = list(';', () => { const name = next(); next('='); return [name, expression()]; });
      return names => { for (const [name, value] of made) Object.defineProperty(names, name, { value: value(names), writable: true, enumerable: true }); };
    }
    const name = next();
    next('=');
    const value = expression();
    next(';');
    return names => {
      let owner = names;
      while (owner && !Object.hasOwn(owner, name)) owner = Object.getPrototypeOf(owner);
      if (!owner) throw new Error(`nothing is known of ${name}`);
      owner[name] = value(names);
    };
  }
  function call(name, inputs, names) {
    if (name in wide) { const all = inputs.flat(); return all.length === 1 ? Array(wide[name]).fill(all[0]) : all; }
    if (name in built) return built[name](...inputs);
    if (!functions[name]) throw new Error(`the shader has no function ${name} that can be worked out`);
    return functions[name](inputs, names.everywhere);
  }
  // A function is read when it is first called: others may be written in ways that are not known here.
  for (let i = 0, deep = 0; i < words.length; i++) {
    if (words[i] === '{') deep++; else if (words[i] === '}') deep--;
    if (deep) continue;
    if (words[i] === 'const') shared.push(i);
    else if (types.test(words[i]) && words[i + 2] === '(') {
      let read;
      functions[words[i + 1]] = (inputs, everywhere) => {
        if (!read) {
          const back = at;
          at = i + 3;
          const wanted = list(')', () => { next(); return next(); });
          read = { wanted, body: statement() };
          at = back;
        }
        const own = Object.create(everywhere);
        read.wanted.forEach((name, k) => { own[name] = inputs[k]; });
        return read.body(own)?.[0];
      };
    }
  }
  return (name, given, ...inputs) => {
    const everywhere = { ...given };
    everywhere.everywhere = everywhere;
    for (const i of shared) { at = i; statement()(everywhere); }
    return functions[name](inputs, everywhere);
  };
}
