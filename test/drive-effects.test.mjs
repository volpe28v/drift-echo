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
const appSource = readFileSync(new URL('../src/drift-dna.js', import.meta.url), 'utf8');

function createApp({ autoZoom = true } = {}) {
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
  let reads = 0;
  function createCanvas() {
    let image;
    const canvas = { width: 0, height: 0 };
    const context = {
      canvas,
      drawImage(source) { image = source; },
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
    ...(id === 'video' ? video : id === 'overlay' ? createCanvas() : {}),
    checked: id === 'autoZoom' ? autoZoom : true, value: values[id], max: limits[id],
    selectedOptions: [{ label: '煙' }],
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {}, getBoundingClientRect: () => ({ width, height }),
  };
  const context = createContext({
    document: { getElementById: element, createElement: createCanvas },
    window: { addEventListener() {} }, ResizeObserver: class { observe() {} },
    devicePixelRatio: 1, console,
  });
  // Expose the real tracker and camera loop without starting playback or requiring a browser codec.
  const hooks = `
    globalThis.app = {
      addCar(index, box, shape, heading, sprite) {
        selectCarSlot(index);
        confirmCar(box, heading, shape.length, shape, sprite);
      },
      begin(frame) {
        isAnalyzing = true;
        backgroundFrame = frame;
        return createDriveTracker(1 / 30);
      },
      tracks: () => tracks,
      updateDualZoom, zoomCropAt, createDriveFrameRenderer, drawFollowers, drawStrobe,
      setIntro(card) { introOverlay = { card, duration: 1000 }; },
      activeTrack: () => dualZoom.active?.track,
      observe(track, sample) {
        sample.index = track.samples.length;
        track.samples.push(sample);
        updateCarEffects(track, sample);
        if (sample.sprite) track.chase.push(sample);
      },
      DriftSmoke,
    };
  `;
  runInContext(trackingSource + '\n' + directorSource + '\nMath.random = () => 0;\n' +
    appSource.replace(/\}\)\(\);\s*$/, hooks + '\n})();'), context);
  return { ...context.app, video: element('video'), overlay: element('overlay'), element, reads: () => reads };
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
    app.updateDualZoom(t);
    if (app.zoomCropAt(t)) { startAt = t; break; }
  }
  assert.ok(startAt >= 8 && startAt < 10);
  assert.equal(app.activeTrack(), first);
  for (let frame = 1; frame < 60; frame++) {
    const t = startAt + frame / 30;
    app.observe(rival, driftSample(rival, t, 60));
    app.updateDualZoom(t);
    assert.ok(app.zoomCropAt(t));
    assert.equal(app.activeTrack(), first);
  }
  app.updateDualZoom(startAt + 2);
  assert.equal(app.zoomCropAt(startAt + 2), null);
  const afterWideHold = startAt + 4.1;
  app.observe(rival, driftSample(rival, afterWideHold - 1 / 30, 60));
  for (let frame = 0; frame < 30 && !app.activeTrack(); frame++) {
    const t = afterWideHold + frame / 30;
    app.observe(rival, driftSample(rival, t, 60));
    app.updateDualZoom(t);
  }
  assert.equal(app.activeTrack(), rival, 'a hidden proposal must not consume a zoom opportunity');
});

test('a new zoom cannot start with less than two seconds of footage left', () => {
  for (const cars of [1, 2]) {
    const app = createApp();
    app.video.duration = 9.5;
    start(app, cars);
    const [track] = app.tracks();
    for (let frame = 0; frame < 9.5 * 30; frame++) {
      const t = frame / 30;
      app.observe(track, driftSample(track, t, 48));
      app.updateDualZoom(t);
      assert.equal(app.zoomCropAt(t), null);
    }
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
  const wide = renderer.prepare(10.05);
  assert.ok(wide.previewDue && wide.zoomChanged);
  assert.equal(wide.crop, null);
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
