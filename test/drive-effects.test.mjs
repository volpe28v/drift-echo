import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

const width = 640;
const height = 240;
const heading = .74;
const shape = { length: 56, breadth: 24 };
const colors = [[31, 86, 131, 255], [145, 33, 38, 255]];
const background = new Uint8ClampedArray(width * height * 4);
for (let i = 0; i < background.length; i += 4) background.set([198, 200, 196, 255], i);

const directorSource = readFileSync(new URL('../src/auto-director.js', import.meta.url), 'utf8');
const trackingSource = readFileSync(new URL('../src/car-tracking.js', import.meta.url), 'utf8');
const spriteSource = readFileSync(new URL('../src/car-sprite.js', import.meta.url), 'utf8');
const selectionSource = readFileSync(new URL('../src/car-selection.js', import.meta.url), 'utf8');
const videoSourceScript = readFileSync(new URL('../src/video-source.js', import.meta.url), 'utf8');
const cameraTimelineSource = readFileSync(new URL('../src/camera-timeline.js', import.meta.url), 'utf8');
const introCardSource = readFileSync(new URL('../src/intro-card.js', import.meta.url), 'utf8');
const coverPickerSource = readFileSync(new URL('../src/cover-picker.js', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../src/drift-dna.js', import.meta.url), 'utf8');

function createApp({ autoZoom = true, Recorder, warn = console.warn, mockVideoSource, onCanvasDraw } = {}) {
  const video = {
    videoWidth: width, videoHeight: height, duration: 20, currentTime: 0, ended: false,
    addEventListener() {}, pause() {},
  };
  const values = {
    visualMode: 'auto', smokeAmount: '3', smokeSensitivity: '3', trailLen: '6',
    trailDensity: '0', chaseCount: '2', chaseDist: '4', strobeTime: '5',
    strobeLen: '8', carLen: '155', rate: '30',
  };
  const limits = { chaseCount: '8', chaseDist: '8', trailLen: '8', strobeTime: '30' };
  const elements = {};
  const timelineChildren = [];
  const timelineParts = new Map();
  const timelineSection = {
    hidden: true,
    open: false,
    ownerDocument: { createElement: () => ({ style: {}, setAttribute() {} }) },
    querySelector(selector) {
      if (!timelineParts.has(selector)) {
        timelineParts.set(selector, {
          textContent: '',
          get firstElementChild() { return timelineChildren[0] ?? null; },
          append(child) { timelineChildren.push(child); },
          replaceChildren() { timelineChildren.length = 0; },
        });
      }
      return timelineParts.get(selector);
    },
  };
  let reads = 0;
  function createCanvas() {
    let image;
    const canvas = { width: 0, height: 0 };
    const context = {
      canvas,
      drawImage(source) { image = source; onCanvasDraw?.(canvas, source); },
      getImageData() { reads++; return { data: image.pixels }; },
      createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; },
      putImageData(data) { canvas.pixels = data.data.slice(); },
      save() {}, restore() {}, scale() {}, translate() {}, rotate() {}, setTransform() {},
      clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, fillText() {},
    };
    canvas.getContext = () => context;
    return canvas;
  }
  const element = id => elements[id] ??= {
    ...(id === 'video' ? video : id === 'overlay' ? createCanvas() : id === 'cameraTimeline' ? timelineSection : {}),
    checked: id === 'autoZoom' ? autoZoom : true, value: values[id], max: limits[id],
    selectedOptions: [{ label: '煙' }],
    style: {},
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {}, getBoundingClientRect: () => ({ width, height }),
    get valueAsNumber() { return Number(this.value); },
  };
  const mockCoverSource = {
    async open() {
      this.controller = new AbortController();
      Object.assign(element('coverVideo'), { duration: 24, readyState: 2, seeking: false });
    },
    async seek(time) { element('coverVideo').currentTime = time; },
    close() { this.controller?.abort(); },
    get signal() { return this.controller?.signal; },
  };
  const context = createContext({
    document: { getElementById: element, createElement: createCanvas },
    window: { addEventListener() {} }, ResizeObserver: class { observe() {} },
    ImageData: class {
      constructor(data, width, height) { Object.assign(this, { data, width, height }); }
    },
    devicePixelRatio: 1, console: { ...console, warn, error: warn },
    MediaRecorder: Recorder, Blob, performance, setTimeout, clearTimeout, AbortController, mockVideoSource, mockCoverSource,
  });
  // Expose the real tracker and camera loop without starting playback or requiring a browser codec.
  const hooks = `
    globalThis.app = {
      addCar(index, box, shape, heading, sprite) {
        workspacePhase = 'ready';
        selectCarSlot(index);
        confirmCar(box, heading, shape.length, shape, sprite);
      },
      begin(frame) {
        workspacePhase = 'exporting';
        backgroundFrame = frame;
        return createDriveTracker(1 / 30);
      },
      tracks: () => tracks,
      analysisBackground: () => backgroundFrame,
      preparedVideo: () => preparedMp4,
      async analyzeWith(exporter) {
        const previousExport = analyzeAndExport, previousBackground = buildBackground;
        analyzeAndExport = async () => { preparedMp4 = await exporter(); };
        buildBackground = async () => ({});
        try {
          await $('analyze').onclick();
        } finally {
          analyzeAndExport = previousExport;
          buildBackground = previousBackground;
        }
      },
      async exportWith(primary, fallback) {
        const previousPrimary = exportFrameByFrame, previousFallback = exportInRealTime;
        exportFrameByFrame = primary;
        exportInRealTime = fallback;
        try {
          await analyzeAndExport({});
        } finally {
          exportFrameByFrame = previousPrimary;
          exportInRealTime = previousFallback;
        }
      },
      updateCameraWork, zoomCropAt, createDriveFrameRenderer, createCameraTimeline, drawFollowers, drawStrobe,
      selectCoverFromTimeline,
      appendIntro, appendEndCard,
      setIntro(card) { introOverlay = { card, duration: 1000 }; },
      activeTrack: () => dualZoom.active?.track,
      observe(track, sample) {
        sample.index = track.samples.length;
        track.samples.push(sample);
        updateCarEffects(track, sample);
        if (sample.sprite) track.chase.push(sample);
      },
      DriftSmoke, openRealtimeRecorder,
    };
  `;
  runInContext([videoSourceScript, selectionSource, trackingSource, spriteSource, directorSource, cameraTimelineSource, introCardSource,
    coverPickerSource, 'Math.random = () => 0;',
    `const originalVideoSource = createVideoSource;
     createVideoSource = video => video === document.getElementById('coverVideo')
       ? mockCoverSource : mockVideoSource ?? originalVideoSource(video);`].join('\n') + '\n' +
    appSource.replace(/\}\)\(\);\s*$/, hooks + '\n})();'), context);
  return { ...context.app, video: element('video'), overlay: element('overlay'), element, timelineChildren, reads: () => reads };
}

function carPosition(frame, index) {
  return index === 0 ? [95 + frame * 4, 109] : [525 - frame * 4, 122];
}

function scene(frame, cars = 2) {
  const pixels = background.slice();
  const cos = Math.cos(heading), sin = Math.sin(heading);
  for (let index = 0; index < cars; index++) {
    const [cx, cy] = carPosition(frame, index);
    for (let y = cy - 29; y <= cy + 29; y++) {
      for (let x = cx - 33; x <= cx + 33; x++) {
        const dx = x - cx, dy = y - cy;
        if (Math.abs(dx * cos + dy * sin) >= 27 || Math.abs(dy * cos - dx * sin) >= 11) continue;
        pixels.set(colors[index], (y * width + x) * 4);
      }
    }
  }
  return { pixels };
}

function start(app, cars = 2) {
  for (let index = 0; index < cars; index++) {
    const [x, y] = carPosition(0, index);
    const color = new Uint8ClampedArray(8 * 8 * 4);
    for (let i = 0; i < color.length; i += 4) color.set(colors[index], i);
    const sprite = { canvas: {
      width: 8, height: 8, getContext: () => ({ getImageData: () => ({ data: color }) }),
    } };
    app.addCar(index, { x: x - 33, y: y - 28, w: 66, h: 56 }, shape, heading, sprite);
  }
  return app.begin({ W: width, H: height, p: background, scale: 1 });
}

function occludedSpriteScene() {
  const W = 160, H = 96;
  const floor = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      floor.set(x >= 74 && x < 80 ? [242, 239, 232, 255] : [198, 200, 196, 255], (y * W + x) * 4);
    }
  }
  function frame(withOcclusion) {
    const p = floor.slice();
    for (let y = 39; y < 57; y++) {
      for (let x = 55; x < 107; x++) {
        if (!withOcclusion || x < 74 || x >= 80) p.set(colors[0], (y * W + x) * 4);
      }
    }
    return { W, H, p, scale: 1 };
  }
  return { floor: { W, H, p: floor, scale: 1 }, frame };
}

test('tap selection rejects a scene cut and finds the full moving car around the tap', () => {
  const createCarSelection = runInContext(selectionSource + '\ncreateCarSelection', createContext({}));
  const { floor, frame } = occludedSpriteScene();
  const reference = frame(false);
  const cut = { ...reference, p: new Uint8ClampedArray(reference.p.length) };
  const selection = createCarSelection(reference, { x: 81, y: 48 });
  selection.compare(cut);
  assert.equal(selection.find(), null);
  selection.compare(floor);
  selection.compare(floor);
  const car = selection.find();
  assert.ok(car && Math.abs(car.w - 52) < 2 && Math.abs(car.h - 18) < 2);
  assert.ok(Math.abs(car.heading) < .01);
  const awayFromCar = createCarSelection(reference, { x: 25, y: 75 });
  awayFromCar.compare(floor);
  assert.equal(awayFromCar.find(), null);
});

test('tap selection excludes positions occupied only in comparison frames', () => {
  const createCarSelection = runInContext(selectionSource + '\ncreateCarSelection', createContext({}));
  for (const { patterned, offsets } of [
    { patterned: true, offsets: [18, 22, -28, -50, 64, 70] },
    { patterned: false, offsets: [18, 18] },
  ]) {
    const W = 200, H = 100, left = 60, top = 42, w = 52, h = 18;
    const floor = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const shade = patterned && Math.floor(y / 10) % 2 ? 128 : 212;
        floor.set([shade, shade, shade, 255], (y * W + x) * 4);
      }
    }
    function frame(offset) {
      const p = floor.slice();
      for (let y = top; y < top + h; y++) {
        for (let x = left + offset; x < left + offset + w; x++) {
          p.set(offset && !patterned ? colors[1] : colors[0], (y * W + x) * 4);
        }
      }
      return { W, H, p, scale: 1 };
    }
    const selection = createCarSelection(frame(0), { x: left + w / 2, y: top + h / 2 });
    for (const offset of offsets) selection.compare(frame(offset));
    const car = selection.find();
    const box = car && { left: car.left, width: car.w, height: car.h };
    assert.ok(car && car.left >= left - 1 && car.left + car.w <= left + w + 1,
      `patterned=${patterned}, box=${JSON.stringify(box)}`);
    assert.ok(car.w >= w - 2 && car.h >= h - 2);
  }
});

test('tap selection preserves a real car that occupies most of the frame width', () => {
  const createCarSelection = runInContext(selectionSource + '\ncreateCarSelection', createContext({}));
  const W = 200, H = 100;
  const floor = new Uint8ClampedArray(W * H * 4);
  for (let index = 0; index < floor.length; index += 4) floor.set([212, 212, 212, 255], index);
  const p = floor.slice();
  for (let y = 37; y < 63; y++) {
    for (let x = 25; x < 175; x++) p.set([184, 189, 190, 255], (y * W + x) * 4);
  }
  const selection = createCarSelection({ W, H, p, scale: 1 }, { x: 100, y: 50 });
  for (let i = 0; i < 4; i++) selection.compare({ W, H, p: floor, scale: 1 });
  const car = selection.find();
  assert.ok(car && car.left === 25 && car.w === 150 && car.h === 26);
});

test('tap selection isolates the car on a textured course even when the camera shifts', () => {
  const createCarSelection = runInContext(selectionSource + '\ncreateCarSelection', createContext({}));
  const W = 180, H = 112, carLeft = 48, carTop = 46, carWidth = 48, carHeight = 20;
  const texture = new Uint8Array((W + 16) * (H + 16));
  let random = 15213;
  for (let i = 0; i < texture.length; i++) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    texture[i] = 84 + (random >>> 25);
  }
  function shot(dx, dy, carOffset) {
    const pixels = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const sceneX = x - dx, sceneY = y - dy;
        const shade = texture[(sceneY + 8) * (W + 16) + sceneX + 8];
        const onCar = sceneX >= carLeft + carOffset && sceneX < carLeft + carOffset + carWidth &&
          sceneY >= carTop && sceneY < carTop + carHeight;
        pixels.set(onCar ? colors[0] : [shade, shade, shade, 255], (y * W + x) * 4);
      }
    }
    return { W, H, p: pixels, scale: 1 };
  }

  const reference = shot(0, 0, 0);
  const tap = { x: 72, y: 56 };
  const stationary = createCarSelection(reference, tap);
  stationary.compare(shot(3, 2, 0));
  stationary.compare(shot(-2, 1, 0));
  assert.equal(stationary.find(), null);

  const moving = createCarSelection(reference, tap);
  moving.compare(shot(3, 2, 0));
  moving.compare(shot(-3, 2, 68));
  moving.compare(shot(2, -3, 72));
  moving.compare(shot(-2, -1, -45));
  const car = moving.find();
  assert.ok(car && Math.abs(car.left - carLeft) <= 2 && Math.abs(car.top - carTop) <= 2);
  assert.ok(Math.abs(car.w - carWidth) <= 3 && Math.abs(car.h - carHeight) <= 3);
});

test('tap selection refuses a nearly full-frame region even when the border is unchanged', () => {
  const createCarSelection = runInContext(selectionSource + '\ncreateCarSelection', createContext({}));
  const W = 180, H = 130;
  const p = new Uint8ClampedArray(W * H * 4).fill(185);
  const changed = p.slice();
  for (let y = 11; y < H - 11; y++) {
    for (let x = 10; x < W - 10; x++) changed.set([74, 74, 74, 255], (y * W + x) * 4);
  }
  const selection = createCarSelection({ W, H, p, scale: 1 }, { x: 90, y: 65 });
  selection.compare({ W, H, p: changed, scale: 1 });
  selection.compare({ W, H, p: changed, scale: 1 });
  assert.equal(selection.find(), null);
});

test('two nearby cars connected by a narrow difference band can be selected separately', () => {
  const createCarSelection = runInContext(selectionSource + '\ncreateCarSelection', createContext({}));
  const W = 188, H = 118;
  const floor = new Uint8ClampedArray(W * H * 4);
  let random = 23;
  for (let i = 0; i < floor.length; i += 4) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const shade = 120 + (random >>> 25);
    floor.set([shade, shade, shade, 255], i);
  }
  const both = floor.slice();
  for (let y = 29; y < 50; y++) for (let x = 76; x < 123; x++) both.set(colors[0], (y * W + x) * 4);
  for (let y = 56; y < 84; y++) for (let x = 53; x < 115; x++) both.set(colors[1], (y * W + x) * 4);
  for (let y = 50; y < 56; y++) for (let x = 94; x < 97; x++) both.set(colors[0], (y * W + x) * 4);
  for (const { tap, top, bottom } of [
    { tap: { x: 96, y: 39 }, top: 29, bottom: 50 },
    { tap: { x: 84, y: 69 }, top: 56, bottom: 84 },
  ]) {
    const selection = createCarSelection({ W, H, p: both, scale: 1 }, tap);
    selection.compare({ W, H, p: floor, scale: 1 });
    selection.compare({ W, H, p: floor, scale: 1 });
    const car = selection.find();
    assert.ok(car && Math.abs(car.top - top) <= 2 && Math.abs(car.top + car.h - bottom) <= 2,
      `tap=${tap.y}, extent=${car?.top}–${car && car.top + car.h}`);
  }
});

test('tap selection can recover between changed edges when the center does not change', () => {
  const createCarSelection = runInContext(selectionSource + '\ncreateCarSelection', createContext({}));
  const W = 160, H = 100;
  const p = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < p.length; i += 4) p.set([200, 200, 200, 255], i);
  const reference = p.slice();
  for (let y = 38; y < 60; y++) for (let x = 51; x < 108; x++) {
    reference.set(x < 54 || x >= 105 || y < 41 || y >= 57
      ? colors[0] : [194, 193, 194, 255], (y * W + x) * 4);
  }
  const selection = createCarSelection({ W, H, p: reference, scale: 1 }, { x: 80, y: 49 });
  selection.compare({ W, H, p, scale: 1 });
  selection.compare({ W, H, p, scale: 1 });
  const car = selection.find();
  assert.ok(car && Math.abs(car.left - 51) <= 1 && Math.abs(car.w - 57) <= 2 && Math.abs(car.h - 22) <= 2);
});

test('tap search widens in stages and avoids duplicate or out-of-range seeks', () => {
  const selectionSearchStages = runInContext(selectionSource + '\nselectionSearchStages', createContext({}));
  const [near, far] = selectionSearchStages(10, 20);
  assert.ok(near.some(time => time > 10) && near.some(time => time < 10));
  assert.ok(far.some(time => time >= 17) && far.some(time => time <= 3));

  const edge = selectionSearchStages(.02, .7).flat();
  assert.equal(edge.length, new Set(edge).size);
  assert.ok(edge.length > 0 && edge.every(time => time >= 0 && time < .7));
  assert.ok(edge.every(time => Math.abs(time - .02) >= .04));
});

test('sprite capture restores the far side of a car without painting over the occluding leg', () => {
  const { captureSpritePixels, fitCarRectangle } = runInContext(
    spriteSource + '\n({ captureSpritePixels, fitCarRectangle })', createContext({}));
  const { floor, frame } = occludedSpriteScene();
  const background = { backgroundFrame: floor };
  const position = { x: 73, y: 48, heading: 0 };
  const capture = { box: { w: 58, h: 30 } };
  const first = captureSpritePixels(frame(false), position, 0, capture, background);
  const firstMask = capture.mask.p;
  const rectangle = fitCarRectangle(first, capture.mask, 52);
  assert.ok(rectangle.usable && Math.abs(rectangle.heading) < .01);
  assert.ok(Math.abs(rectangle.length - 52) < 2);

  const isolated = captureSpritePixels(frame(true), position, .03, { box: capture.box }, background);
  const recovered = captureSpritePixels(frame(true), position, .03, capture, background);
  assert.notEqual(capture.mask.p, firstMask);
  assert.equal(recovered.image.data, first.image.data, 'the pixel buffer is reused for the same crop size');
  const alphaAt = ({ image }, x, y) => {
    const left = Math.round(position.x - image.width / 2);
    const top = Math.round(position.y - image.height / 2);
    return image.data[((y - top) * image.width + x - left) * 4 + 3];
  };
  assert.equal(alphaAt(isolated, 97, 48), 0);
  assert.ok(alphaAt(recovered, 97, 48) > 0);
  assert.equal(alphaAt(recovered, 77, 48), 0);
});

test('car observers keep their previous frame independently of video playback', () => {
  const createObserver = runInContext(trackingSource + '\ncreateCarObserver', createContext({}));
  const reference = { W: width, H: height, p: background, scale: 1 };
  const tracks = [{ shape, box: { x: 62, y: 81, w: 66, h: 56 }, samples: [] }];
  const makeFrame = index => ({ ...reference, p: scene(index, 1).pixels });
  const first = createObserver(tracks, 1 / 30, reference);
  const second = createObserver(tracks, 1 / 30, reference);
  assert.equal(first(makeFrame(0), 0)[0], null);
  assert.equal(second(makeFrame(1), 0)[0], null);
  assert.ok(first(makeFrame(1), 1 / 30)[0]);
  assert.equal(second(makeFrame(1), 1 / 30)[0], null);
});

test('the car front follows a full turn across the rectangle axis wrap', () => {
  const { followCarRectangle, headingAlongTravel } = runInContext(
    trackingSource + '\n({ followCarRectangle, headingAlongTravel })', createContext({}));
  let front = { heading: 0, t: 0, turnRate: 0 };
  for (let index = 1; index <= 128; index++) {
    const turn = index * Math.PI / 64;
    const axis = ((turn + Math.PI / 2) % Math.PI) - Math.PI / 2;
    const t = index / 30;
    const pose = followCarRectangle({ heading: axis }, front, t);
    assert.ok(pose.reliable);
    assert.ok(Math.cos(pose.heading - turn) > .999);
    assert.ok(Math.cos(headingAlongTravel(axis, turn - .45, pose.heading) - turn) > .999);
    front = { ...pose, t };
  }
});

test('travel uses current movement and ignores stale history after a stop or tracking gap', () => {
  const measureTravel = runInContext(trackingSource + '\nmeasureTravel', createContext({}));
  const samples = Array.from({ length: 9 }, (_, index) => ({ t: index / 30, x: index * 3, y: 16 }));
  assert.equal(measureTravel(samples, 9 / 30, { x: 27, y: 16 }, 55), 0);
  const stopped = [...samples, { t: .3, x: 24, y: 16 }, { t: 10 / 30, x: 24, y: 16 }];
  assert.equal(measureTravel(stopped, 11 / 30, { x: 24, y: 16 }, 55), undefined);
  assert.equal(measureTravel(samples, .7, { x: 68, y: 20 }, 55), undefined);
});

test('manual selection estimates the body axis and falls back to box orientation on a plain frame', () => {
  const estimateBodyAxis = runInContext(trackingSource + '\nestimateBodyAxis', createContext({}));
  const [x, y] = carPosition(0, 0);
  const frame = { W: width, H: height, scale: 1, p: scene(0, 1).pixels };
  const axis = estimateBodyAxis(frame, { x, y }, { w: 62, h: 50 });
  assert.ok(Math.abs(axis - heading) < .08);
  assert.equal(estimateBodyAxis({ ...frame, p: background }, { x, y }, { w: 22, h: 50 }), Math.PI / 2);
});

test('crossing cars keep separate tracks and smoke with zoom off and one read per input frame', () => {
  const app = createApp({ autoZoom: false });
  const trackFrame = start(app);
  let bothSmoking = false;
  for (let frame = 0; frame < 98; frame++) {
    const t = frame / 30;
    trackFrame(t, scene(frame));
    bothSmoking ||= app.tracks().every(track => track.smoke.puffs.some(puff => t - puff.t < .2));
  }
  assert.equal(app.reads(), 98);
  assert.ok(bothSmoking);
  for (const [index, track] of app.tracks().entries()) {
    assert.ok(track.samples.length > 55);
    for (const sample of track.samples.filter(sample => Math.abs(sample.t - 1.8) > .4)) {
      assert.ok(Math.abs(sample.x - carPosition(sample.t * 30, index)[0]) < 15);
    }
    assert.ok(Math.abs(track.samples.at(-1).x - carPosition(97, index)[0]) < 12);
  }
});

test('a car hidden during a crossing resumes its own track', () => {
  const app = createApp();
  const trackFrame = start(app);
  for (let frame = 0; frame < 93; frame++) {
    trackFrame(frame / 30, scene(frame, frame >= 48 && frame < 70 ? 1 : 2));
    if (frame === 69) {
      const [visible, hidden] = app.tracks();
      assert.ok(visible.samples.at(-1).t > 2);
      assert.ok(hidden.samples.at(-1).t < 2);
    }
  }
  for (const [index, track] of app.tracks().entries()) {
    assert.ok(Math.abs(track.samples.at(-1).x - carPosition(92, index)[0]) < 10);
  }
});

test('both cars are reacquired after their predicted positions get stuck at the crossing', () => {
  const app = createApp({ autoZoom: false });
  const trackFrame = start(app);
  for (let frame = 0; frame < 21; frame++) trackFrame(frame / 30, scene(frame));
  const tracks = app.tracks();
  const lastSeen = tracks.map((track, index) => {
    const sample = track.samples.at(-1);
    sample.x = index === 0 ? 302 : 326;
    track.vx = track.vy = 0;
    return sample.t;
  });
  for (let frame = 21; frame < 48; frame++) trackFrame(frame / 30, scene(frame));
  assert.equal(app.reads(), 48);
  for (const [index, track] of tracks.entries()) {
    const firstRecovered = track.samples.find(sample => sample.t > lastSeen[index]);
    assert.ok(firstRecovered && firstRecovered.t - lastSeen[index] < .6);
    assert.equal(firstRecovered.speed, 0, 'reacquiring a car must not add a movement spike');
    assert.ok(Math.abs(firstRecovered.x - carPosition(firstRecovered.t * 30, index)[0]) < 10);
    assert.ok(track.smoke.puffs.some(puff => puff.t > firstRecovered.t));
  }
});

function driftSample(track, t, angle) {
  const x = track.samples.length
    ? track.samples.at(-1).x + 2
    : track.box.x + track.box.w / 2;
  return {
    t, x, y: 110, vx: 60, vy: 0, speed: 60, pathDistance: track.samples.length * 2,
    drift: angle, apparentLength: track.shape.length, trackingValid: true, zoomValid: true,
  };
}

test('the shared zoom holds the chosen car for two seconds through tracking loss', () => {
  const app = createApp();
  start(app);
  const [first, rival] = app.tracks();
  let startAt;
  for (let frame = 0; frame <= 320; frame++) {
    const t = frame / 30;
    app.observe(first, driftSample(first, t, 33));
    app.observe(rival, driftSample(rival, t, 0));
    app.updateCameraWork(t);
    if (app.zoomCropAt(t)?.zoom >= 1.5) { startAt = t; break; }
  }
  assert.ok(startAt >= 4 && startAt < 5);
  assert.equal(app.activeTrack(), first);
  for (let frame = 1; frame < 60; frame++) {
    const t = startAt + frame / 30;
    app.observe(rival, driftSample(rival, t, 60));
    app.updateCameraWork(t);
    assert.ok(app.zoomCropAt(t).zoom >= 1.5);
    assert.equal(app.activeTrack(), first);
  }
  app.updateCameraWork(startAt + 2);
  const follow = app.zoomCropAt(startAt + 2);
  assert.equal(follow.zoom, 1.2);
  assert.equal(app.activeTrack(), undefined);
  app.updateCameraWork(startAt + 3);
  assert.deepEqual(app.zoomCropAt(startAt + 3), follow, 'losing the chosen car does not pan to the other car');
  const afterGap = startAt + 4.1;
  app.observe(rival, driftSample(rival, afterGap - 1 / 30, 60));
  for (let frame = 0; frame < 30 && !app.activeTrack(); frame++) {
    const t = afterGap + frame / 30;
    app.observe(rival, driftSample(rival, t, 60));
    app.updateCameraWork(t);
  }
  assert.equal(app.activeTrack(), rival, 'a hidden proposal must not consume a zoom opportunity');
});

test('auto zoom begins at full frame and pans at 1.2x between close shots', () => {
  const app = createApp();
  start(app, 1);
  const [track] = app.tracks();
  for (let frame = 0; frame < 120; frame++) {
    const t = frame / 30;
    app.observe(track, driftSample(track, t, 0));
    app.updateCameraWork(t);
    assert.equal(app.zoomCropAt(t), null);
  }
  app.observe(track, driftSample(track, 4, 0));
  app.updateCameraWork(4);
  assert.equal(app.zoomCropAt(4).zoom, 1.2);

  track.director.startZoom(4.2, 310, 110);
  for (let frame = 0; frame < 60; frame++) {
    const t = 4.2 + frame / 30;
    app.observe(track, { ...driftSample(track, t, 0), x: 310 + frame * .2 });
    assert.ok(app.zoomCropAt(t).zoom >= 1.5);
  }

  const startAt = 6.2;
  const previous = app.zoomCropAt(startAt);
  assert.equal(previous.zoom, 1.2);
  let last = previous;
  for (let frame = 0; frame <= 44; frame++) {
    const t = startAt + frame / 30;
    app.observe(track, { ...driftSample(track, t, 0), x: 322 + frame * 2 });
    const crop = app.zoomCropAt(t);
    assert.equal(crop.zoom, 1.2);
    assert.ok(Math.abs(crop.x - last.x) < 6, 'the wide follow camera moves smoothly');
    last = crop;
  }
  assert.ok(last.x > previous.x + 40);
  app.element('autoZoom').checked = false;
  assert.equal(app.zoomCropAt(7.7), null);
  app.element('autoZoom').checked = true;
  app.video.ended = true;
  assert.equal(app.zoomCropAt(7.7), null);
});

test('a new close crop cannot take time away from the final wide shot', () => {
  for (const cars of [1, 2]) {
    const app = createApp();
    app.video.duration = 2.5;
    start(app, cars);
    const [track] = app.tracks();
    for (let frame = 0; frame < 2.5 * 30; frame++) {
      const t = frame / 30;
      app.observe(track, driftSample(track, t, 48));
      app.updateCameraWork(t);
      const crop = app.zoomCropAt(t);
      assert.ok(!crop || crop.zoom === 1.2);
      if (t >= 2) assert.equal(crop, null);
    }
  }
});

test('the camera schedule caps the opening and reserves wide footage only at the ends', () => {
  const CameraSchedule = runInContext(directorSource + '\nCameraSchedule', createContext({}));
  const long = new CameraSchedule(60);
  assert.equal(long.openingUntil, 8);
  const schedule = new CameraSchedule(29);
  assert.ok(Math.abs(schedule.openingUntil - 5.8) < .001);
  assert.equal(schedule.endingFrom, 27);
  assert.equal(schedule.canStartClose(25), true);
  assert.equal(schedule.canStartClose(25.01), false);

  assert.equal(schedule.isWide(5.7), true);
  for (let t = 5.81; t < 27; t += .11) assert.equal(schedule.isWide(t), false);
  assert.equal(schedule.isWide(27), true);
});

test('the opening wide can end with a visible car before its movement is confirmed', () => {
  for (const cars of [1, 2]) {
    const app = createApp();
    app.video.duration = 29;
    start(app, cars);
    const [track] = app.tracks();
    for (let frame = 160; frame <= 174; frame++) {
      const t = frame / 30;
      app.observe(track, { ...driftSample(track, t, 0), x: 110, speed: 0, trackingValid: false });
      app.updateCameraWork(t);
      if (frame < 174) assert.equal(app.zoomCropAt(t), null);
    }
    assert.equal(track.motion.driveStartedAt, null);
    assert.equal(app.zoomCropAt(174 / 30)?.zoom, 1.2);
    app.updateCameraWork(26);
    assert.equal(app.zoomCropAt(26)?.zoom, 1.2);
    app.updateCameraWork(27);
    assert.equal(app.zoomCropAt(27), null);
  }
});

test('opening ends at 20 percent even if there is no recent rectangle fit', () => {
  for (const hasTrack of [false, true]) {
    const app = createApp();
    app.video.duration = 38.7;
    start(app, 2);
    const [track] = app.tracks();
    const limit = app.video.duration / 5;
    if (hasTrack) {
      app.observe(track, { ...driftSample(track, limit - .06, 0), x: 280, zoomValid: false });
      app.observe(track, { ...driftSample(track, limit - .02, 0), zoomValid: false, trackingValid: false });
    }
    app.updateCameraWork(limit - .01);
    assert.equal(app.zoomCropAt(limit - .01), null);
    app.updateCameraWork(limit);
    assert.equal(app.zoomCropAt(limit)?.zoom, 1.2);
    assert.equal(track.director.followShot.targetX, hasTrack ? 280 : track.box.x + track.box.w / 2);
  }
});

test('a continuous drift gets one close cut even through tracking loss and a sign flip', () => {
  const app = createApp();
  app.video.videoWidth = 2000;
  start(app, 1);
  const [track] = app.tracks();
  const cuts = new Set();
  for (let frame = 0; frame < 20 * 30; frame++) {
    const t = frame / 30;
    if (t < 9 || t > 9.23) app.observe(track, driftSample(track, t, t < 11 ? 39 : -39));
    app.updateCameraWork(t);
    if (app.zoomCropAt(t)?.zoom >= 1.5) cuts.add(track.director.lastZoomAt);
    if (t > 4.3 && t < 18) assert.ok(app.zoomCropAt(t));
  }
  assert.equal(cuts.size, 1);
  assert.ok([...cuts][0] < 4.3, 'a single lap can get its close cut near the first good drift');
});

test('a sustained straight or a confirmed switchback opens another close cut', () => {
  for (const isSwitchback of [false, true]) {
    const app = createApp();
    app.video.videoWidth = 2000;
    start(app, 1);
    const [track] = app.tracks();
    const cuts = new Set();
    const neutralUntil = isSwitchback ? 10.16 : 10.6;
    for (let frame = 0; frame < 20 * 30; frame++) {
      const t = frame / 30;
      const angle = t < 10 ? 38 : t < neutralUntil ? 4 : isSwitchback ? -38 : 38;
      app.observe(track, driftSample(track, t, angle));
      app.updateCameraWork(t);
      if (app.zoomCropAt(t)?.zoom >= 1.5) cuts.add(track.director.lastZoomAt);
    }
    assert.equal(cuts.size, 2);
    assert.ok([...cuts][1] > neutralUntil && [...cuts][1] < 12);
  }
});

test('smoke keeps emitting progressively lighter puffs after drift angle drops', () => {
  for (const fps of [15, 30, 60]) {
    const { DriftSmoke } = createApp();
    const smoke = new DriftSmoke();
    const samples = [];
    function sample(frame, angle, tracked = true) {
      const t = frame / fps, distance = t * 140;
      samples.push({ t, x: distance, y: 120, vx: 140, vy: 0, speed: 140, pathDistance: distance });
      smoke.update(samples, angle, 48, tracked, true);
      return smoke.puffs.filter(puff => puff.t === t);
    }
    for (let frame = 0; frame < fps; frame++) sample(frame, 48);
    const tail = [];
    for (let frame = fps; frame < 3 * fps; frame++) tail.push(...sample(frame, 0));
    assert.ok(tail.length > 8);
    assert.ok(tail[0].t < 1.15 && tail.at(-1).t > 2.3);
    assert.ok(tail.at(-1).alpha < tail[0].alpha * .06);
    assert.equal(sample(3 * fps, 0).length, 0);
    for (let frame = 3 * fps + 1; frame <= 4 * fps; frame++) sample(frame, 48);
    assert.ok(smoke.density > .99);
    assert.equal(sample(4 * fps + 1, 48, false).length, 0);
    assert.ok(smoke.puffs.length > 0);
  }
});

test('preview stays capped at 15 fps but updates immediately on a zoom cut', () => {
  const app = createApp();
  start(app, 1);
  const [track] = app.tracks();
  const renderer = app.createDriveFrameRenderer();
  const canvas = { width, height };
  const ctx = {
    canvas,
    save() {}, restore() {}, scale() {}, translate() {}, drawImage() {},
    measureText() { return { width: 20 }; }, fillRect() {}, fillText() {},
  };

  // Inspecting a frame alone must not defer a later preview.
  assert.ok(renderer.prepare(8).previewDue);
  assert.equal(renderer.paintRecording(ctx, renderer.prepare(8.01), { copyPreview: false }), false);
  assert.ok(renderer.prepare(8.02).previewDue);
  renderer.paintLivePreview(8.02);
  assert.equal(renderer.prepare(8.04).previewDue, false);

  track.director.startZoom(8.05, 210, 110);
  const zoomed = renderer.prepare(8.05);
  assert.ok(zoomed.previewDue && zoomed.zoomChanged && zoomed.crop);
  assert.ok(renderer.paintRecording(ctx, zoomed, { copyPreview: true }));
  assert.equal(renderer.prepare(8.08).previewDue, false);
  assert.ok(renderer.prepare(8.12).previewDue);

  renderer.paintLivePreview(10.04);
  const follow = renderer.prepare(10.05);
  assert.ok(follow.previewDue && follow.zoomChanged);
  assert.equal(follow.crop.zoom, 1.2);
});

test('camera timeline merges recorded runs and shows the time and actual magnification of each cut', () => {
  const app = createApp();
  start(app, 1);
  const [track] = app.tracks();
  const panel = app.element('cameraTimeline');
  const timeline = app.createCameraTimeline(panel, 20, 1.2);
  const renderer = app.createDriveFrameRenderer(timeline);
  const ctx = {
    canvas: { width, height },
    save() {}, restore() {}, scale() {}, translate() {}, drawImage() {},
    measureText() { return { width: 20 }; }, fillRect() {}, fillText() {},
  };
  const record = time => renderer.paintRecording(ctx, renderer.prepare(time), {});
  renderer.prepare(0);
  assert.equal(panel.hidden, true, 'preview preparation is not part of the recorded timeline');
  record(0);
  record(4);
  track.director.startZoom(8, 210, 110);
  record(8);
  record(9);
  record(10);
  record(12);
  record(18);
  record(19);
  timeline.finish();

  const [wide, firstFollow, close, follow, ending] = app.timelineChildren;
  assert.equal(app.timelineChildren.length, 5);
  assert.deepEqual(app.timelineChildren.map(button => button.style.width), ['20%', '20%', '10%', '40%', '10%']);
  assert.deepEqual(app.timelineChildren.map(button => button.style.left), ['0%', '20%', '40%', '50%', '90%']);
  assert.match(wide.title, /0:00\.0〜0:04\.0　全景 1\.0倍/);
  assert.match(firstFollow.title, /0:04\.0〜0:08\.0　追従 1\.2倍/);
  assert.match(close.title, /0:08\.0〜0:10\.0　寄り 1\.5倍/);
  assert.match(follow.title, /0:10\.0〜0:18\.0　追従 1\.2倍/);
  assert.match(ending.title, /0:18\.0〜0:20\.0　全景 1\.0倍/);
  close.onclick();
  assert.equal(panel.querySelector('.cameraTimelineDetail').textContent, close.title);
});

test('the preview is copied before recording-only titles and labels are painted', () => {
  const app = createApp();
  const renderer = app.createDriveFrameRenderer();
  const intro = { width, height };
  const source = {};
  const events = [];
  app.setIntro(intro);
  const canvas = { width, height };
  const ctx = {
    canvas,
    save() {}, restore() {},
    drawImage(image) { events.push(image === source ? 'source' : 'intro'); },
    measureText() { return { width: 20 }; },
    fillRect() {},
    fillText(label) { events.push(label); },
  };
  app.overlay.getContext().drawImage = image => {
    assert.equal(image, canvas);
    events.push('preview');
  };
  renderer.paintRecording(ctx, renderer.prepare(0), { source, copyPreview: true, introElapsed: 0 });
  assert.deepEqual(events, ['source', 'preview', 'intro']);

  events.length = 0;
  renderer.paintRecording(ctx, renderer.prepare(1), { source, copyPreview: true, introElapsed: 1000 });
  assert.deepEqual(events, ['source', 'preview', '煙']);
});

test('the animated intro keeps the 900 ms driving and audio offset', async () => {
  const app = createApp();
  const frames = [];
  const card = {};
  let paintedAt;
  const canvas = { getContext: () => ({ drawImage(drawn) { frames.push({ drawn, elapsed: paintedAt }); } }) };
  await app.appendIntro(canvas, { card, paint(elapsed) { paintedAt = elapsed; } }, async (duration, fps, paint) => {
    assert.equal(duration, 900);
    assert.equal(fps, 30);
    for (const elapsed of [0, 450, 900]) paint(elapsed);
  });
  assert.deepEqual(frames, [0, 450, 900].map(elapsed => ({ drawn: card, elapsed })));
});

test('the end card reveals stamps from both cars in drive order and paints each stamp once', async () => {
  const stamped = [];
  let trailCanvas;
  const app = createApp({ onCanvasDraw(canvas, source) {
    if (!source?.stamp) return;
    stamped.push(source.stamp);
    trailCanvas = canvas;
  } });
  start(app);
  const [first, second] = app.tracks();
  const sprite = stamp => ({ canvas: { stamp }, x: 200, y: 100, w: 40, h: 25 });
  for (let i = 0; i < 7; i++) {
    first.samples.push({ t: 4 + i * 7, sprite: sprite(`first-${i}`) });
    second.samples.push({ t: 7 + i * 9, sprite: i === 3 ? null : sprite(`second-${i}`) });
  }
  const ctx = {
    createRadialGradient: () => ({ addColorStop() {} }),
    drawImage() {}, save() {}, restore() {}, fillRect() {}, translate() {}, rotate() {}, scale() {}, fillText() {},
    measureText: () => ({ width: 100 }),
  };
  await app.appendEndCard({ width, height, getContext: () => ctx }, async (duration, fps, paint) => {
    assert.equal(duration, 3400);
    assert.equal(fps, 30);
    paint(319);
    assert.deepEqual(stamped, []);
    paint(320);
    assert.deepEqual(stamped, ['first-0']);
    paint(1070);
    assert.deepEqual(stamped, ['first-0', 'second-0', 'first-3']);
    paint(1820);
    assert.deepEqual(stamped, ['first-0', 'second-0', 'first-3', 'first-6', 'second-6']);
    paint(3400);
    assert.equal(stamped.length, 5);
  });
  assert.equal(trailCanvas.width, 0);
});

test('intro artwork animates the title and fits two car cutouts in either orientation', () => {
  const images = [], letters = [];
  const gradient = { addColorStop() {} };
  function createCanvas() {
    const ctx = {
      globalAlpha: 1,
      createRadialGradient: () => gradient, createLinearGradient: () => gradient, createPattern: () => null,
      save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, moveTo() {}, bezierCurveTo() {}, stroke() {},
      translate() {}, rotate() {}, fillRect() {},
      drawImage(image, x, y, w, h) { images.push({ image, x, y, w, h, alpha: this.globalAlpha }); },
      fillText(text) { letters.push({ text, alpha: this.globalAlpha }); },
    };
    return { getContext: () => ctx };
  }
  const createIntroCard = runInContext(introCardSource + '\ncreateIntroCard', createContext({
    document: { createElement: createCanvas },
  }));
  const sprite = { w: 64, h: 40, canvas: { width: 64, height: 40 } };
  for (const [width, height] of [[1280, 720], [720, 1280]]) {
    const intro = createIntroCard({ width, height }, [{ sprite, heading: .5 }, { sprite, heading: -1 }]);
    intro.paint(0);
    assert.deepEqual(letters.splice(0).map(letter => letter.alpha), [0, 0]);
    assert.equal(images.splice(0).filter(image => image.alpha > 0).length, 0);
    intro.paint(900);
    assert.deepEqual(letters.splice(0), [{ text: 'DRIFT', alpha: 1 }, { text: 'ECHO', alpha: 1 }]);
    const cars = images.splice(0).filter(image => image.alpha === 1);
    assert.equal(cars.length, 2);
    assert.ok(cars.every(({ x, y, w, h }) => x >= 0 && y >= 0 && x + w <= width && y + h <= height));
  }
});

function recordSpriteFrame(app, renderer, track, t, x, pathDistance) {
  const canvas = { width: 32, height: 18 };
  app.observe(track, { t, x, y: 110, pathDistance, drift: 0, trackingValid: false,
    sprite: { canvas, x, y: 110, w: 32, h: 18 } });
  renderer.prepare(t);
  return canvas;
}

test('long recordings dispose old images but keep all end-card stamps and maximum effect settings', () => {
  const app = createApp({ autoZoom: false });
  app.video.duration = 45;
  app.element('strobeTime').value = '30';
  app.element('strobeLen').value = '20';
  app.element('chaseCount').value = '8';
  app.element('chaseDist').value = '8';
  start(app);
  const [track] = app.tracks();
  const renderer = app.createDriveFrameRenderer();
  const images = [];
  for (let frame = 0; frame <= 45 * 30; frame++) {
    const t = frame / 30;
    images.push(recordSpriteFrame(app, renderer, track, t, 60 + t * 32, t * 32));
  }

  assert.equal(track.samples.length, images.length);
  assert.ok(images.filter(canvas => canvas.width === 0).length > images.length * .40);
  for (let index = 0; index < images.length; index += 3) {
    assert.equal(track.samples[index].sprite.canvas, images[index]);
    assert.equal(images[index].width, 32);
  }
  const oldestStamp = track.strobe.stamps.find(stamp => stamp.t < 14 && stamp.sample.index % 3 !== 0);
  assert.equal(oldestStamp.sample.sprite, null);
  const stamps = [];
  app.drawStrobe(45, (sample, _alpha, t) => {
    assert.equal(sample.sprite.canvas.width, 32);
    stamps.push(t);
  });
  assert.ok(stamps.length > 25 && stamps[0] > 15 && stamps[0] < 17);
  const followers = [];
  app.drawFollowers(45, sample => {
    assert.equal(sample.sprite.canvas.width, 32);
    followers.push(sample.t);
  });
  assert.equal(followers.length, 8);
  assert.ok(Math.abs(followers[0] - (45 - 8 * .8)) <= 1 / 30);
});

test('single-car chase keeps its last image through a long tracking gap', () => {
  const app = createApp({ autoZoom: false });
  start(app, 1);
  const [track] = app.tracks();
  const renderer = app.createDriveFrameRenderer();
  recordSpriteFrame(app, renderer, track, 0, 50, 0);
  const lastImage = recordSpriteFrame(app, renderer, track, .05, 55, 5);
  renderer.prepare(15);
  const followers = [];
  app.drawFollowers(15, sample => followers.push(sample.sprite.canvas));
  assert.ok(followers.length > 0);
  assert.ok(followers.every(canvas => canvas === lastImage && canvas.width === 32));
});

test('an old image within the maximum afterimage distance stays available', () => {
  const app = createApp({ autoZoom: false });
  start(app, 1);
  const [track] = app.tracks();
  const renderer = app.createDriveFrameRenderer();
  recordSpriteFrame(app, renderer, track, 0, 50, 0);
  const earlierImage = recordSpriteFrame(app, renderer, track, .05, 55, 5);
  for (let second = 1; second <= 20; second++) {
    recordSpriteFrame(app, renderer, track, second, 75, 25);
  }
  assert.equal(track.samples[1].sprite.canvas, earlierImage);
  assert.equal(earlierImage.width, 32);
});

test('switching exporters after a failure disposes the first attempt and preserves its background', async () => {
  const warnings = [];
  const app = createApp({ autoZoom: false, warn: (...args) => warnings.push(args) });
  start(app, 1);
  const [track] = app.tracks();
  const renderer = app.createDriveFrameRenderer();
  const image = recordSpriteFrame(app, renderer, track, 0, 50, 0);
  const background = app.analysisBackground();
  let fellBack = false;
  await app.exportWith(async () => {
    throw new Error('simulated decoder failure');
  }, async () => {
    fellBack = true;
    assert.equal(app.analysisBackground(), background);
    assert.equal(app.tracks().length, 0);
    assert.equal(app.preparedVideo(), null);
    assert.equal(image.width, 0);
    assert.equal(track.samples[0].sprite, null);
  });
  assert.ok(fellBack);
  assert.equal(warnings.length, 1);
});

test('real-time recording releases its stream and canvas even if recorder startup throws', () => {
  let streamStops = 0;
  class Recorder {
    state = 'inactive';
    start() { throw new Error('start failed'); }
  }
  const app = createApp({ Recorder });
  const canvas = {
    width: 640, height: 240, getContext: () => ({}),
    captureStream: () => ({ getTracks: () => [{ stop() { streamStops++; } }] }),
  };
  assert.throws(() => app.openRealtimeRecorder(canvas, 'video/mp4', 30), /start failed/);
  assert.equal(streamStops, 1);
  assert.equal(canvas.width, 0);
  assert.equal(canvas.height, 0);
});

test('real-time recording returns its last chunk and cleanup can be called twice', async () => {
  let streamStops = 0, recorderStops = 0;
  class Recorder {
    state = 'inactive';
    start() { this.state = 'recording'; }
    stop() {
      this.state = 'inactive';
      recorderStops++;
      this.ondataavailable?.({ data: new Blob(['test video']) });
      this.onstop?.();
    }
  }
  const app = createApp({ Recorder });
  const canvas = {
    width: 640, height: 240, getContext: () => ({}),
    captureStream: () => ({ getTracks: () => [{ stop() { streamStops++; } }] }),
  };
  const recording = app.openRealtimeRecorder(canvas, 'video/mp4', 30);
  const output = await recording.finish();
  assert.equal(output.type, 'video/mp4');
  assert.equal(await output.text(), 'test video');
  recording.close();
  recording.close();
  assert.equal(recorderStops, 1);
  assert.equal(streamStops, 1);
  assert.equal(canvas.width, 0);
});

test('export controls recover after a failed repeat and a replacement clears the old result', async () => {
  const mockVideoSource = { async open() {}, async reset() {}, async seek() {} };
  const app = createApp({ mockVideoSource, warn() {} });
  const file = app.element('file');
  file.files = [{ name: 'first.mp4', size: 20 }];
  await file.onchange({ target: file });
  const analyze = app.element('analyze'), save = app.element('webm');
  const panel = app.element('cameraTimeline');
  assert.equal(analyze.disabled, true);
  assert.equal(save.disabled, true);
  app.addCar(0, { x: 40, y: 40, w: 60, h: 30 }, shape, heading, null);

  const first = new Blob(['first result']);
  function recordTimeline() {
    const timeline = app.createCameraTimeline(panel, 20, 1.2, app.selectCoverFromTimeline);
    timeline.record(0, null);
    timeline.record(8, { zoom: 1.6 });
    timeline.finish();
    assert.equal(panel.hidden, true, 'the timeline stays hidden while writing');
  }
  await app.analyzeWith(async () => {
    assert.equal(file.disabled, true);
    assert.equal(analyze.disabled, true);
    assert.equal(save.disabled, true);
    recordTimeline();
    return first;
  });
  await new Promise(setImmediate);
  assert.equal(save.disabled, false);
  assert.equal(app.preparedVideo(), first);
  assert.equal(panel.hidden, false);
  assert.equal(panel.open, false);
  assert.equal(app.element('coverVideo').currentTime, 5);
  app.timelineChildren[1].onclick();
  await Promise.resolve();
  assert.equal(app.element('coverVideo').currentTime, 14);
  assert.equal(app.element('coverTimeValue').textContent, '0:14.0');
  app.element('coverTime').value = '10.25';
  app.element('coverTime').oninput();
  await Promise.resolve();
  assert.equal(app.element('coverVideo').currentTime, 10.25);
  panel.open = true;

  await app.analyzeWith(async () => { throw new Error('export failed'); });
  assert.equal(file.disabled, false);
  assert.equal(analyze.disabled, false);
  assert.equal(save.disabled, true);
  assert.equal(app.preparedVideo(), null);
  assert.equal(panel.hidden, true);
  assert.equal(panel.open, false);

  await app.analyzeWith(async () => {
    recordTimeline();
    return new Blob(['retry result']);
  });
  await new Promise(setImmediate);
  assert.equal(save.disabled, false);
  assert.equal(panel.hidden, false);
  file.files = [{ name: 'second.mp4', size: 24 }];
  await file.onchange({ target: file });
  assert.equal(app.preparedVideo(), null);
  assert.equal(analyze.disabled, true);
  assert.equal(save.disabled, true);
  assert.equal(file.disabled, false);
  assert.equal(app.element('boxBtn').disabled, false);
  assert.equal(panel.hidden, true);
  assert.equal(app.timelineChildren.length, 0);
  assert.equal(app.element('coverPicker').hidden, true);
});
