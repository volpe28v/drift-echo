// Scores every saved drive (see capture.mjs) with the code as it is now, without a browser.
//   node scripts/drive-check/score.mjs                 the table, and the worst moments of each drive
//   node scripts/drive-check/score.mjs --save before   keeps the scores as work/drive-check/scores/before.json
//   node scripts/drive-check/score.mjs --against before   the table with the change from the kept scores
//   node scripts/drive-check/score.mjs --moments 12    how many moments to list for each drive (0 for none)
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { pageScripts, readPageScripts } from '../../test-support/page-scripts.mjs';

const flag = name => { const at = process.argv.indexOf('--' + name); return at < 0 ? null : process.argv[at + 1]; };
const out = process.cwd() + '/work/drive-check';
const videos = JSON.parse(readFileSync(new URL('videos.json', import.meta.url), 'utf8'));
const page = runInNewContext(readPageScripts(...pageScripts.filter(name => !['i18n.js', 'drift-dna.js'].includes(name))) +
  '\n({ createReplayCourse, createGroundProjection, estimateLineTilt, estimateTileTilt, estimateGroundTilt, estimateTiltFromCar })',
  { console, performance, atob, document: undefined });

// A saved array of numbers comes back as the kind of array it was.
const kinds = { Uint8Array, Uint8ClampedArray, Float32Array, Float64Array, Int16Array, Int32Array, Uint16Array, Uint32Array };
const revive = value => {
  if (!value || typeof value !== 'object') return value;
  if (value.typed && value.base64 !== undefined) {
    const bytes = Buffer.from(value.base64, 'base64');
    return new kinds[value.typed](bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }
  for (const key of Object.keys(value)) value[key] = revive(value[key]);
  return value;
};

// What a real car cannot do, as limits. Each is a first guess to be set against the moments a person calls wrong.
const limits = {
  spin: 420,     // degrees a second the body turns
  whip: 2600,    // degrees a second, each second, the turning itself changes: a twitch
  snap: 360,     // degrees a second the drift angle changes
  kink: 300,     // degrees a second the direction of travel changes, while moving
  surge: 2.2,    // times the speed changes within a tenth of a second, while moving
  backward: 100, // degrees between where the body points and where it goes, while moving
  moving: 1.5,   // car lengths a second from which the car counts as moving
};
const degrees = radians => radians * 180 / Math.PI;
const turn = (to, from) => { const d = (to - from) % 360; return d > 180 ? d - 360 : d < -180 ? d + 360 : d; };

function findFaults(points) {
  const rows = points.map((point, i) => {
    const before = points[i - 1], after = points[i + 1];
    const a = before ?? point, b = after ?? point, span = b.t - a.t;
    const vx = span > 0 ? (b.x - a.x) / span : 0, vz = span > 0 ? (b.z - a.z) / span : 0;
    return { t: point.t, heading: degrees(point.heading), speed: Math.hypot(vx, vz), going: degrees(Math.atan2(vz, vx)), near: span > 0 && span < .4 };
  });
  const faults = [], seen = { spin: [], whip: [], snap: [], kink: [], backward: [], surge: [] };
  const add = (kind, row, size) => { seen[kind].push(size); if (size > limits[kind]) faults.push({ kind, t: row.t, size }); };
  for (let i = 1; i < rows.length - 1; i++) {
    const before = rows[i - 1], row = rows[i], after = rows[i + 1];
    if (!row.near || !Number.isFinite(row.heading)) continue;
    const moving = row.speed >= limits.moving && before.speed >= limits.moving && after.speed >= limits.moving;
    const spinIn = turn(row.heading, before.heading) / (row.t - before.t), spinOut = turn(after.heading, row.heading) / (after.t - row.t);
    const spin = turn(after.heading, before.heading) / (after.t - before.t);
    add('spin', row, Math.abs(spin));
    const whip = Math.abs(spinOut - spinIn) / ((after.t - before.t) / 2);
    add('whip', row, whip);
    if (!moving) continue;
    const slip = turn(row.heading, row.going);
    const snap = turn(turn(after.heading, after.going), turn(before.heading, before.going)) / (after.t - before.t);
    add('snap', row, Math.abs(snap));
    const kink = turn(after.going, before.going) / (after.t - before.t);
    add('kink', row, Math.abs(kink));
    add('backward', row, Math.abs(slip));
    const far = rows.find((other, j) => j > i && other.t - row.t >= .1);
    if (far && far.t - row.t < .2 && far.speed >= limits.moving) {
      const surge = Math.max(far.speed / row.speed, row.speed / far.speed);
      add('surge', row, surge);
    }
  }
  // How near the limits the drive runs: the size that one frame in a hundred passes, and the largest.
  const peaks = Object.fromEntries(Object.entries(seen).map(([kind, sizes]) => {
    sizes.sort((a, b) => a - b);
    return [kind, sizes.length ? [sizes[Math.floor((sizes.length - 1) * .99)], sizes.at(-1)] : [0, 0]];
  }));
  return { faults, peaks };
}

// Faults that follow each other within a quarter of a second are one moment of the drive.
function gatherMoments(faults) {
  const moments = [];
  for (const fault of [...faults].sort((a, b) => a.t - b.t)) {
    const last = moments.at(-1);
    if (last && fault.t - last.to <= .25) { last.to = fault.t; last.kinds[fault.kind] = Math.max(last.kinds[fault.kind] ?? 0, fault.size); last.count++; }
    else moments.push({ from: fault.t, to: fault.t, kinds: { [fault.kind]: fault.size }, count: 1 });
  }
  return moments;
}

function scoreDrive(file) {
  const drive = revive(JSON.parse(readFileSync(`${out}/captures/${file}`, 'utf8')));
  const { samples, car, width, height, duration } = drive;
  const projection = drive.projection && page.createGroundProjection(drive.projection.corners, drive.projection.ratio, drive.projection.eye);
  const course = page.createReplayCourse(samples, projection, car, width, height, duration);
  const found_ = course ? findFaults(course.points) : { faults: [], peaks: {} };
  // What a person saw the car really do is no fault, however wild.
  const real = videos[drive.name]?.real ?? [];
  const faults = found_.faults.filter(fault => !real.some(span => fault.t >= span.from && fault.t <= span.to)), { peaks } = found_;
  const excused = found_.faults.length - faults.length;
  const counts = {};
  for (const { kind } of faults) counts[kind] = (counts[kind] ?? 0) + 1;
  const truth = videos[drive.name]?.truth ?? null;
  // The tilt each way of finding it gives today, from what the page handed it when the drive was saved.
  const found = {};
  for (const [step, { given }] of Object.entries(drive.estimates ?? {})) {
    let answer = null;
    try { answer = page[step](...given); } catch (error) { answer = { failed: error.message }; }
    found[step] = answer && (answer.failed ? answer : { degrees: answer.angle ?? answer.degrees, direction: answer.direction ?? 0, exact: answer.exact });
  }
  return { tag: file.replace(/\.json$/, ''), name: drive.name, mode: drive.mode, seconds: duration, points: course?.points.length ?? 0,
    read: samples.filter(sample => sample.trackingValid).length / Math.max(1, samples.length),
    used: drive.projection?.tilt ?? { degrees: 0, direction: 0 }, offered: drive.auto, truth, found,
    size: course?.carScale ?? null, excused, counts, peaks, moments: gatherMoments(faults) };
}

const scores = readdirSync(`${out}/captures`).filter(name => name.endsWith('.json')).sort().map(scoreDrive);
const kept = flag('against') && JSON.parse(readFileSync(`${out}/scores/${flag('against')}.json`, 'utf8'));
const kindNames = ['spin', 'whip', 'snap', 'kink', 'backward', 'surge'];
const tiltText = tilt => tilt?.failed ? 'failed' : tilt && Number.isFinite(tilt.degrees) ? `${Math.round(tilt.degrees)}°${tilt.direction ? `@${Math.round(tilt.direction)}` : ''}` : '-';
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const pad = (text, width) => String(text).padEnd(width);

console.log('TILT    what was used for the drive, what each way of finding it gives, and the tilt a person judged right');
console.log(pad('drive', 22) + pad('used', 9) + pad('lines', 9) + pad('car', 9) + pad('tiles', 9) + pad('backdrop', 10) + pad('right', 10) + pad('off by', 12) + pad('size', 7) + 'right size');
for (const s of scores) {
  const signed = value => `${value > 0 ? '+' : ''}${Math.round(value)}°`;
  const off = s.truth && Number.isFinite(s.truth.degrees) ? signed(s.used.degrees - s.truth.degrees) +
    (Number.isFinite(s.truth.direction) ? ` @${signed(s.used.direction - s.truth.direction)}` : ' @?') : '?';
  console.log(pad(s.tag, 22) + pad(tiltText(s.used), 9) + pad(tiltText(s.found.estimateLineTilt), 9) + pad(tiltText(s.found.estimateTiltFromCar), 9) +
    pad(tiltText(s.found.estimateTileTilt), 9) + pad(tiltText(s.found.estimateGroundTilt), 10) + pad(tiltText(s.truth), 10) + pad(off, 12) + pad(s.size ?? '-', 7) + (s.truth?.size ?? '-'));
}
console.log('\nMOVES   frames past each limit, and how many separate moments they make' + (kept ? `   (change from "${flag('against')}")` : ''));
console.log(pad('drive', 22) + pad('sec', 6) + pad('read', 6) + kindNames.map(kind => pad(kind, 10)).join('') + pad('moments', 10) + 'real');
for (const s of scores) {
  const old = kept?.find(other => other.tag === s.tag);
  const change = (now, was) => old ? `${now}${now === was ? '' : ` (${now > was ? '+' : ''}${now - was})`}` : String(now);
  console.log(pad(s.tag, 22) + pad(s.seconds.toFixed(0), 6) + pad(Math.round(s.read * 100) + '%', 6) +
    kindNames.map(kind => pad(change(s.counts[kind] ?? 0, old?.counts[kind] ?? 0), 10)).join('') + pad(change(s.moments.length, old?.moments.length ?? 0), 10) + s.excused);
}
const size = value => value < 10 ? value.toFixed(1) : String(Math.round(value));
console.log('\nPEAKS   the size one frame in a hundred passes / the largest, against the limit');
console.log(pad('', 22) + pad('', 12) + kindNames.map(kind => pad(`>${limits[kind]}`, 12)).join(''));
for (const s of scores) console.log(pad(s.tag, 34) + kindNames.map(kind => pad(s.peaks[kind] ? s.peaks[kind].map(size).join('/') : '-', 12)).join(''));
const listed = Number(flag('moments') ?? 8);
if (listed) for (const s of scores) {
  console.log(`\n${s.tag}: the ${Math.min(listed, s.moments.length)} longest of ${s.moments.length} moments`);
  for (const moment of [...s.moments].sort((a, b) => b.count - a.count).slice(0, listed).sort((a, b) => a.from - b.from)) {
    console.log(`  ${clock(moment.from)}-${clock(moment.to)}  ` + Object.entries(moment.kinds).map(([kind, size]) => `${kind} ${size < 10 ? size.toFixed(1) : Math.round(size)}`).join(', '));
  }
}
if (flag('save')) {
  mkdirSync(`${out}/scores`, { recursive: true });
  writeFileSync(`${out}/scores/${flag('save')}.json`, JSON.stringify(scores));
  console.log(`\nkept as work/drive-check/scores/${flag('save')}.json`);
}
