// Takes the logos on the driver out of the author's drawings and writes src/replay-cabin-logos.js.
// Usage: node scripts/build-logos.mjs [folder of the drawings]
// The drawings are not a part of this repository. It takes pdftocairo (poppler) and ffmpeg to read them.
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';

const folder = process.argv[2] ?? 'logos', sheet = `${folder}/enjoy smile logo一式.ai`, zero = `${folder}/MRD_ZERO.png`;
const read = (command, args) => execFileSync(command, args, { maxBuffer: 1e9 });
const svg = read('pdftocairo', ['-svg', sheet, '-']).toString();
const hex = color => '#' + color.match(/[\d.]+/g).map(share => Math.round(share * 2.55).toString(16).padStart(2, '0')).join('');

// Every shape on the sheet, with its places laid out on the page.
const shapes = [...svg.slice(svg.indexOf('</defs>')).matchAll(/<path ([^>]*?)\/>/g)].map(([, text]) => {
  const tell = name => text.match(new RegExp(`(?:^| )${name}="([^"]*)"`))?.[1];
  const [a, b, c, d, e, f] = tell('transform')?.match(/-?[\d.]+/g).map(Number) ?? [1, 0, 0, 1, 0, 0];
  const steps = [...tell('d').matchAll(/([MLCZ])([^MLCZ]*)/g)].map(([, kind, rest]) => {
    const n = (rest.match(/-?[\d.]+/g) ?? []).map(Number), at = [];
    for (let i = 0; i < n.length; i += 2) at.push([a * n[i] + c * n[i + 1] + e, b * n[i] + d * n[i + 1] + f]);
    return [kind, at];
  });
  const paint = value => !value || value === 'none' ? null : value.startsWith('url') ? 'fade' : hex(value);
  return { fill: paint(tell('fill')), stroke: paint(tell('stroke')), width: +(tell('stroke-width') ?? 0), steps };
});

// The white letters of a picture as shapes: the line between light and dark, with what is nearly straight left out.
function trace({ data, wide, tall }, level) {
  const at = (x, y) => x < 0 || y < 0 || x >= wide || y >= tall ? 0 : data[y * wide + x], next = new Map(), key = ([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`;
  for (let y = -1; y < tall; y++) for (let x = -1; x < wide; x++) {
    const v = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)], corners = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], into = [], out = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      if ((v[i] >= level) === (v[j] >= level)) continue;
      const swap = i > 1, [p, q] = swap ? [j, i] : [i, j], t = (level - v[p]) / (v[q] - v[p]);
      (v[i] >= level ? out : into).push(corners[p].map((value, k) => value + (corners[q][k] - value) * t));
    }
    into.forEach((from, i) => next.set(key(from), [from, out[i]]));
  }
  const thin = line => {
    if (line.length < 3) return line;
    const [a, b] = [line[0], line.at(-1)], long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let most = 0, where = 0;
    line.forEach(([x, y], i) => { const off = a === b || long === 1 ? Math.hypot(x - a[0], y - a[1]) : Math.abs((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / long; if (i && i < line.length - 1 && off > most) [most, where] = [off, i]; });
    return most < .4 ? [a, b] : [...thin(line.slice(0, where + 1)).slice(0, -1), ...thin(line.slice(where))];
  };
  const steps = [];
  while (next.size) {
    const line = [];
    for (let step = next.values().next().value; step; step = next.get(key(step[1]))) { line.push(step[0]); next.delete(key(step[0])); }
    if (line.length < 12) continue;
    const half = line.length >> 1, round = [...thin(line.slice(0, half + 1)).slice(0, -1), ...thin([...line.slice(half), line[0]]).slice(0, -1)];
    steps.push(...round.map((place, i) => [i ? 'L' : 'M', [place]]), ['Z', []]);
  }
  return steps;
}

const bounds = list => {
  const all = list.flatMap(({ steps, width, stroke }) => steps.flatMap(([, at]) => at.flatMap(([x, y]) => stroke ? [[x - width / 2, y - width / 2], [x + width / 2, y + width / 2]] : [[x, y]])));
  const [xs, ys] = [0, 1].map(k => all.map(place => place[k]));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
// Whole steps from place to place, a tenth of the measure of the drawing each.
function pack(list, fine = 10) {
  const [left, top, right, bottom] = bounds(list), packed = [];
  for (const { fill, stroke, width, steps } of list) {
    let x = 0, y = 0, startX = 0, startY = 0, path = '';
    for (const [kind, at] of steps) {
      const whole = at.map(([a, b]) => [Math.round((a - left) * fine), Math.round((b - top) * fine)]);
      if (kind === 'Z') { path += 'z'; [x, y] = [startX, startY]; continue; }
      // A pen that is put down where it already is draws nothing.
      if (kind === 'L' && whole[0][0] === x && whole[0][1] === y) continue;
      path += (kind === 'M' ? 'M' + whole[0].join(' ') : kind.toLowerCase() + whole.map(([a, b]) => `${a - x} ${b - y}`).join(' ')).replaceAll(' -', '-');
      [x, y] = whole.at(-1);
      if (kind === 'M') [startX, startY] = [x, y];
    }
    path = path.replace(/M-?\d+[ -]\d+z?(?=M|$)/g, '');
    const last = packed.at(-1), pen = stroke ? [stroke, Math.round(width * fine)] : [];
    if (!path) continue;
    if (last && !pen.length && last.length === 2 && last[0] === fill) last[1] += path; else packed.push([fill, path, ...pen]);
  }
  return { wide: Math.round((right - left) * fine), tall: Math.round((bottom - top) * fine), shapes: packed };
}

// The fade behind the letters in the ball is a square that the sheet cuts round.
const round = shape => {
  const [left, top, right, bottom] = bounds([shape]), x = (left + right) / 2, y = (top + bottom) / 2, r = (right - left) / 2, k = r * .5523;
  return { ...shape, steps: [['M', [[x + r, y]]], ['C', [[x + r, y + k], [x + k, y + r], [x, y + r]]], ['C', [[x - k, y + r], [x - r, y + k], [x - r, y]]], ['C', [[x - r, y - k], [x - k, y - r], [x, y - r]]], ['C', [[x + k, y - r], [x + r, y - k], [x + r, y]]], ['Z', []]] };
};
const pick = (...spans) => spans.flatMap(([from, to = from]) => shapes.slice(from, to + 1));
const mrd = pick([161, 162]);

// The letters of ZERO are only in a picture. The MRD above them is the one of the sheet.
const [zeroWide, zeroTall] = [779, 364], pixels = read('ffmpeg', ['-v', 'error', '-i', zero, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
const channel = tell => Uint8Array.from({ length: zeroWide * zeroTall }, (_, i) => tell(pixels[i * 3], pixels[i * 3 + 1], pixels[i * 3 + 2]));
const white = { fill: '#ffffff', steps: trace({ data: channel((r, g, b) => b), wide: zeroWide, tall: zeroTall }, 140) };
const orange = channel((r, g, b) => r > 200 && b < 100 ? 1 : 0), spots = [...orange.keys()].filter(i => orange[i]);
const [xs, ys] = [spots.map(i => i % zeroWide), spots.map(i => i / zeroWide | 0)].map(list => [list.reduce((a, b) => Math.min(a, b)), list.reduce((a, b) => Math.max(a, b)) + 1]);
const [left, top, right, bottom] = bounds(mrd), [red, green, blue] = [0, 1, 2].map(k => pixels[spots[spots.length >> 1] * 3 + k]);
const orangePaint = '#' + [red, green, blue].map(value => value.toString(16).padStart(2, '0')).join(''), blackPaint = '#' + [...pixels.subarray(0, 3)].map(value => value.toString(16).padStart(2, '0')).join('');
const over = mrd.map(({ steps }) => ({ fill: orangePaint, steps: steps.map(([kind, at]) => [kind, at.map(([x, y]) => [xs[0] + (x - left) / (right - left) * (xs[1] - xs[0]), ys[0] + (y - top) / (bottom - top) * (ys[1] - ys[0])])]) }));
const board = { fill: blackPaint, steps: [['M', [[0, 0]]], ['L', [[zeroWide, 0]]], ['L', [[zeroWide, zeroTall]]], ['L', [[0, zeroTall]]], ['Z', []]] };

// The letters of DDLABO are cut out of their plate. Without its outline, the longest of the ways, they stand alone.
const ways = shapes[331].steps.reduce((list, step) => { if (step[0] === 'M') list.push([]); list.at(-1).push(step); return list; }, []);
const across = steps => { const [from, , to] = bounds([{ steps }]); return to - from; }, plate = ways.reduce((a, b) => across(b) > across(a) ? b : a);
const laboWord = [{ steps: ways.filter(way => way !== plate).flat() }, ...pick([332, 338])].map(({ steps }) => ({ fill: '#ffffff', steps }));

const logos = {
  smile: pack([round(shapes[0]), ...pick([1, 22])]),
  smileBand: pack(pick([46, 67])),
  smileWhite: pack(pick([47, 67])),
  smileWord: pack(pick([47, 65])),
  ball: pack([round(shapes[23]), ...pick([43, 45])]),
  ballWhite: pack(pick([69, 70])),
  hrd: pack(pick([163, 171], [179, 216])),
  mrd: pack(mrd),
  mrdOrange: pack(mrd.map(({ steps }) => ({ fill: orangePaint, steps }))),
  zero: pack([board, ...over, white], 3),
  labo: pack(pick([271, 330])),
  laboBar: pack(pick([331, 338])),
  laboWord: pack(laboWord),
};
const colors = [...svg.match(/<linearGradient id="linear-pattern-1".*?<\/linearGradient>/s)[0].matchAll(/offset="([^"]*)" stop-color="([^"]*)"/g)];
const fade = [0, .25, .5, .75, 1].map(share => { const [, at, color] = colors.reduce((a, b) => Math.abs(b[1] - share) < Math.abs(a[1] - share) ? b : a); return [+(+at).toFixed(3), hex(color)]; });
const text = `// Generated by scripts/build-logos.mjs from the drawings of enjoy smile Co., whose logos these are.
// Each has its measures and its shapes: the color, the way of the pen, and the color and width of a line around it.
// 'fade' is the blue that goes down into green.
const replayCabinLogoFade = ${JSON.stringify(fade)};
const replayCabinLogoShapes = {
${Object.entries(logos).map(([name, logo]) => `  ${name}: ${JSON.stringify(logo)},`).join('\n')}
};
`;
await writeFile(new URL('../src/replay-cabin-logos.js', import.meta.url), text);
for (const [name, logo] of Object.entries(logos)) console.log(name, logo.wide, logo.tall, logo.shapes.length, JSON.stringify(logo).length);
console.log(text.length, 'characters', orangePaint, blackPaint);
