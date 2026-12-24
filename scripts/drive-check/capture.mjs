// Writes the browser script that reads one sample video the way the page does and saves what the drive is built from.
//   node scripts/drive-check/capture.mjs <name> [auto | <degrees>[@<direction>]]   -> work/drive-check/run-<tag>.js
//   node scripts/drive-check/capture.mjs <name> peek                               -> a picture to find the car in
// The written script is run in a real browser (Playwright's run-code), since reading a video needs one. It saves
// work/drive-check/captures/<tag>.json, which score.mjs works from without a browser.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const root = process.cwd(), out = root + '/work/drive-check';
const [name, mode = 'auto'] = process.argv.slice(2);
const videos = JSON.parse(readFileSync(new URL('videos.json', import.meta.url), 'utf8'));
const video = videos[name];
if (!video) throw new Error(`${name} is not in videos.json: ${Object.keys(videos).join(', ')}`);
const peek = mode === 'peek';
const forced = /^[\d.]+(@-?[\d.]+)?$/.test(mode) ? mode.split('@').map(Number) : null;
if (!peek && !forced && mode !== 'auto') throw new Error('the tilt is auto, peek or degrees[@direction]');
const tag = peek ? `${name}-peek` : `${name}-${forced ? `${forced[0]}at${forced[1] ?? 0}` : 'auto'}`;
const html = readFileSync(root + '/outputs/drift-dna.html', 'utf8');
mkdirSync(out + '/captures', { recursive: true });

// Runs in the page before the video is given: keeps what the page's own steps are handed and what they answer.
function watch(forced) {
  const plain = value => JSON.parse(JSON.stringify(value, (key, v) => {
    if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return null;
    if (ArrayBuffer.isView(v)) {
      let text = '';
      const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return { typed: v.constructor.name, base64: btoa(text) };
    }
    return typeof v === 'function' || v instanceof Element ? undefined : v;
  }));
  const kept = globalThis.__drive = { estimates: {}, course: null, arm: false, plain };
  const guide = groundGuideForTilt;
  groundGuideForTilt = (width, height, degrees, direction = 0) => {
    if (kept.arm && forced) [degrees, direction] = [forced[0], forced[1] ?? 0];
    const made = guide(width, height, degrees, direction);
    if (made?.corners) made.corners.tilt = { degrees, direction };
    return made;
  };
  const project = createGroundProjection;
  createGroundProjection = (corners, ratio, eye = null) => {
    const made = project(corners, ratio, eye);
    if (made) made.given = { corners: corners.map(({ x, y }) => ({ x, y })), ratio, eye, tilt: corners.tilt ?? null };
    return made;
  };
  for (const step of ['estimateLineTilt', 'estimateTileTilt', 'estimateGroundTilt', 'estimateTiltFromCar']) {
    const run = globalThis[step];
    globalThis[step] = (...given) => {
      const answer = run(...given);
      kept.estimates[step] = { given: plain(given), answer: plain(answer ?? null) };
      return answer;
    };
  }
  // Every reading of the car as a box: the car's pixels it was given, and what it made of them.
  kept.boxes = [];
  const box = fitCarBox;
  fitCarBox = (sprite, mask, projection, length, uncertain = false) => {
    const fit = box(sprite, mask, projection, length, uncertain);
    if (sprite && mask) kept.boxes.push(plain({ sprite: { x: sprite.x, y: sprite.y, w: sprite.w, h: sprite.h }, mask: { w: mask.w, h: mask.h, p: mask.p }, length, uncertain,
      floor: projection.given?.tilt ?? null, fit: fit && { x: fit.x, y: fit.y, heading: fit.heading, length: fit.length, usable: fit.usable, score: fit.score } }));
    return fit;
  };
  const build = createReplayCourse;
  createReplayCourse = (samples, projection, car, width, height, duration) => {
    kept.course = plain({
      samples: samples.map(({ sprite, detectedRectangle, ...sample }) => sample),
      projection: projection?.given ?? null,
      car: { box: car.box, shape: car.shape, heading: car.heading,
        groundRectangle: car.groundRectangle && { usable: car.groundRectangle.usable, length: car.groundRectangle.length } },
      width, height, duration,
    });
    return kept.built = build(samples, projection, car, width, height, duration);
  };
}

const steps = peek ? `
  await page.screenshot({ path: ${JSON.stringify(`${out}/${tag}.png`)} });
  const box = await page.locator("#overlay").boundingBox();
  return JSON.stringify({ overlay: box, video: await page.evaluate(() => { const v = document.querySelector("#video"); return [v.videoWidth, v.videoHeight, v.duration]; }) });` : `
  const box = await page.locator("#overlay").boundingBox();
  await page.mouse.click(box.x + box.width * ${video.car[0]}, box.y + box.height * ${video.car[1]});
  await page.waitForFunction(() => { const prompt = document.getElementById("groundAnglePrompt"); return prompt.hidden || !/確認/.test(prompt.textContent); }, null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(2500);
  const picked = await page.evaluate(() => document.getElementById("groundAngleValue").textContent);
  const auto = await page.evaluate(() => ({ degrees: Number(document.getElementById("groundAngle").value), shown: document.getElementById("groundAngleValue").textContent }));
  ${forced ? `await page.evaluate(degrees => { const input = document.getElementById("groundAngle"); input.value = String(Math.max(1, Math.min(75, degrees)));
    __drive.arm = true; input.dispatchEvent(new Event("input", { bubbles: true })); }, ${forced[0]});` : ''}
  await page.click("#pathGarageTab");
  await page.click("#driveReplay summary");
  await page.waitForFunction(() => __drive.course && document.getElementById("driveReplay").open && document.getElementById("garageLoading").hidden, null, { timeout: 400000 });
  await page.waitForTimeout(1500);
  // The tilt the page settles on by itself can come after the car is read, so it is asked for again here.
  if (${!forced}) Object.assign(auto, await page.evaluate(() => ({ degrees: Number(document.getElementById("groundAngle").value), shown: document.getElementById("groundAngleValue").textContent })));
  const data = await page.evaluate(auto => ({ name: ${JSON.stringify(name)}, mode: ${JSON.stringify(mode)}, taken: new Date().toISOString(), auto,
    estimates: __drive.estimates, boxes: __drive.boxes, ...__drive.course }), auto);
  const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(data => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    link.download = "drive.json"; document.body.append(link); link.click();
  }, data)]);
  await download.saveAs(${JSON.stringify(`${out}/captures/${tag}.json`)});
  return JSON.stringify({ tag: ${JSON.stringify(tag)}, samples: data.samples.length, tilt: data.projection?.tilt ?? null, picked, auto, errors: await page.evaluate(() => globalThis.__errors) });`;

writeFileSync(`${out}/run-${tag}.js`, `async (page) => {
  const html = ${JSON.stringify(html)};
  await page.unroute("**/*").catch(() => {});
  await page.route("http://localhost:4199/**", route => route.fulfill({ status: 200, contentType: "text/html", body: html }));
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("http://localhost:4199/?3d");
  await page.evaluate(() => { globalThis.__errors = []; addEventListener("error", event => __errors.push(String(event.message))); addEventListener("unhandledrejection", event => __errors.push(String(event.reason))); });
  await page.evaluate(${watch.toString()}, ${JSON.stringify(forced)});
  await page.setInputFiles("#file", ${JSON.stringify(`${root}/work/sample-videos/${video.file}`)});
  await page.waitForTimeout(7000);
  if (await page.isVisible("#startFreshEdit")) await page.click("#startFreshEdit");
  await page.waitForTimeout(500);${steps}
}`);
console.log(`work/drive-check/run-${tag}.js`);
