import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { pageScripts, readPageScripts } from '../test-support/page-scripts.mjs';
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
const perspectiveSource = readFileSync(new URL('../src/perspective.js', import.meta.url), 'utf8');
const tiltPadSource = readFileSync(new URL('../src/tilt-pad.js', import.meta.url), 'utf8');
const selectionSource = readFileSync(new URL('../src/car-selection.js', import.meta.url), 'utf8');
const driftAnalysisSource = readFileSync(new URL('../src/drift-analysis.js', import.meta.url), 'utf8');
const i18nSource = readFileSync(new URL('../src/i18n.js', import.meta.url), 'utf8');
const introCardSource = readFileSync(new URL('../src/intro-card.js', import.meta.url), 'utf8');
const editHistorySource = readFileSync(new URL('../src/edit-history.js', import.meta.url), 'utf8');
const appSource = readFileSync(new URL('../src/drift-dna.js', import.meta.url), 'utf8');
// Every script the page loads before the one that runs it, in the page's own order: the app is tried as it is built.
const pageSource = readPageScripts(...pageScripts.filter(name => name !== 'drift-dna.js'));

function createApp({ autoZoom = true, Recorder, warn = console.warn, mockVideoSource, mockEditHistory, mockDriveCollection, savedCourse, Image, indexedDB, onCanvasDraw,
  navigator = {}, localStorage, address = '', DriftAudio, clock = { performance, setTimeout } } = {}) {
  const video = {
    videoWidth: width, videoHeight: height, duration: 20, currentTime: 0, ended: false,
    addEventListener() {}, pause() {},
  };
  const values = {
    visualMode: 'auto', smokeColor: 'white', smokeAmount: '3', smokeSensitivity: '3', trailLen: '6',
    trailDensity: '0', chaseCount: '2', chaseDist: '4', strobeTime: '5',
    strobeLen: '8', carLen: '155', rate: '30', groundAngle: '0', shiftSize: '100',
  };
  const limits = { chaseCount: '8', chaseDist: '8', trailLen: '8', strobeTime: '30' };
  const elements = {};
  const scrollTargets = [];
  const windowEvents = new Map();
  let reads = 0;
  function createCanvas() {
    let image;
    const canvas = { width: 0, height: 0 };
    const context = {
      canvas,
      drawImage(source) { image = source; onCanvasDraw?.(canvas, source, context); },
      getImageData() {
        reads++;
        return { data: image.pixelsForSize?.(canvas.width, canvas.height) ?? image.pixels };
      },
      createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; },
      createRadialGradient() {
        const stops = canvas.gradientStops = new Map();
        return { addColorStop(offset, color) { stops.set(offset, color); } };
      },
      createLinearGradient() {
        const stops = canvas.tintStops = new Map();
        return { addColorStop(offset, color) { stops.set(offset, color); } };
      },
      putImageData(data) { canvas.pixels = data.data.slice(); },
      save() {}, restore() {}, scale() {}, translate() {}, rotate() {}, setTransform() {},
      transform(...matrix) { this.lastTransform = matrix; },
      clearRect() {}, fillRect() {}, strokeRect() {}, setLineDash() {}, fillText() {},
      beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, ellipse() {}, stroke() {}, arc() {}, fill() {},
      createPattern: () => ({}), measureText: () => ({ width: 20 }), clip() {}, rect() {}, quadraticCurveTo() {}, bezierCurveTo() {}, arcTo() {}, roundRect() {}, strokeText() {},
    };
    canvas.getContext = () => context;
    return canvas;
  }
  // What the garage builds for itself: enough of an element to be filled, labelled and put in place.
  const nodeParts = () => ({
    hidden: false, className: '', dataset: {}, children: [], options: [], elements: [],
    style: { setProperty(name, value) { this[name] = value; } },
    classList: { add() {}, remove() {}, toggle() {} },
    get childElementCount() { return this.children.length; },
    append(...added) { this.children.push(...added); }, replaceChildren(...added) { this.children = added; },
    after() {}, addEventListener() {}, focus() {}, contains: () => false,
    setAttribute(name, value) { (this.attributes ??= {})[name] = value; },
    getAttribute(name) { return this.attributes?.[name] ?? null; },
    querySelector: () => createNode(), querySelectorAll: () => [], cloneNode: () => createNode(), toDataURL: () => 'data:image/jpeg;base64,AA',
  });
  function createNode() {
    return Object.defineProperties(createCanvas(), Object.getOwnPropertyDescriptors(nodeParts()));
  }
  const element = id => elements[id] ??= {
    children: [], options: [], elements: [], append() {}, addEventListener() {}, removeEventListener() {}, contains: () => false,
    querySelector: () => createNode(), querySelectorAll: () => [], cloneNode: () => createNode(),
    ...(id === 'video' ? video : id === 'overlay' || id === 'groundPad' ? createCanvas() :
      {}),
    checked: id === 'autoZoom' ? autoZoom : !['replayRealColor', 'replayTires', 'movingCamera', 'tireMarks'].includes(id), value: values[id], max: limits[id],
    selectedOptions: [{ label: '煙' }],
    dataset: {},
    style: { setProperty(name, value) { this[name] = value; } },
    classList: { add() {}, remove() {}, toggle() {} },
    scrollIntoView() { scrollTargets.push(id); },
    focus() {},
    setAttribute(name, value) { (this.attributes ??= {})[name] = value; },
    getAttribute(name) { return this.attributes?.[name] ?? null; },
    removeAttribute(name) { delete this[name]; if (this.attributes) delete this.attributes[name]; },
    getBoundingClientRect: () => ({ left: 0, top: 0, bottom: height, width, height }),
  };
  const outputVideo = element('outputVideo');
  Object.assign(outputVideo, {
    duration: 24, readyState: 1, currentTime: 0, videoWidth: width, videoHeight: height, paused: true,
    pause() { this.paused = true; },
    removeAttribute(name) { delete this[name]; },
    load() { this.currentTime = 0; },
  });
  Object.assign(element('replayClock'), {
    heard: {}, addEventListener(type, listener) { this.heard[type] = listener; }, paused: true, currentTime: 0,
    pause() { this.paused = true; },
    removeAttribute(name) { delete this[name]; },
    load() { this.currentTime = 0; },
  });
  const videoUrls = new Map();
  const downloads = [];
  let nextVideoUrl = 0;
  const context = createContext({
    atob, btoa,
    document: {
      documentElement: { lang: 'ja', style: { setProperty() {}, removeProperty() {} }, classList: { toggle() {} } },
      addEventListener() {},
      getElementById: element,
      querySelectorAll(selector) {
        const name = selector.slice(1, -1);
        return Object.values(elements).filter(node => node.getAttribute(name) !== null);
      },
      createElement(tag) {
        // A link is a node like any other, and clicking one that downloads is noted.
        if (tag === 'a') return Object.assign(createNode(), { click() { downloads.push({ href: this.href, filename: this.download }); } });
        return createNode();
      },
    },
    window: { indexedDB, localStorage, location: { search: address }, innerHeight: height * 2, scrollTo() {}, addEventListener(type, listener) { windowEvents.set(type, listener); } },
    ResizeObserver: class { observe() {} },
    ImageData: class {
      constructor(data, width, height) { Object.assign(this, { data, width, height }); }
    },
    devicePixelRatio: 1, console: { ...console, warn, error: warn },
    MediaRecorder: Recorder, Blob, File, navigator, clearTimeout, ...clock, AbortController, mockVideoSource, mockEditHistory, mockDriveCollection, savedCourse, ...DriftAudio && { DriftAudio }, ...Image && { Image },
    URL: {
      createObjectURL(blob) {
        const url = `blob:video-${nextVideoUrl++}`;
        videoUrls.set(url, blob);
        return url;
      },
      revokeObjectURL(url) { videoUrls.delete(url); },
    },
  });
  // Expose the real tracker and camera loop without starting playback or requiring a browser codec.
  const hooks = `
    globalThis.app = {
      addCar(box, shape, heading, sprite, mask, frame) {
        workspacePhase = 'ready';
        confirmCar(box, heading, shape.length, shape, sprite, undefined, mask, frame);
      },
      setTapDetector(detect) { detectCarAt = detect; },
      readMovingDrive, findCarUnderMovingCamera, movingDoneText, setGroundAngle, tireGround: () => engineVoice.ground, phase: () => workspacePhase,
      // What each part of the moving camera is asked for, without reading a video.
      listenToMoving({ film, level, moves, make }) {
        if (film) readMovingFilm = film;
        if (level) levelMovingDrive = level;
        if (moves) readCameraMoves = moves;
        if (make) makeMovingSmoke = async file => { preparedMp4 = await make(file); };
      },
      // The sound of the moving camera, with \`filmed\` as what is read of the video and \`work\` in place of the worker.
      makeMovingSound({ filmed, work }, ...asked) {
        readFilmedSound = async () => filmed;
        workEngineSound = work;
        DriftAudio.encodeSound = async file => file;
        return makeMovingSound(...asked);
      },
      listenToTilt(read) { readTiltFromMotion = read; },
      // The car as it is after its box was measured where it was chosen, which needs its pixels.
      layBox() {
        const { x, y, w, h } = selectedCar.box, half = selectedCar.shape.length / 2, middle = [x + w / 2, y + h / 2];
        const [nose, tail] = [half, -half].map(d => groundProjection.toGround(middle[0] + Math.cos(selectedCar.heading) * d, middle[1] + Math.sin(selectedCar.heading) * d));
        selectedCar.groundRectangle = { usable: true, box: true, length: Math.hypot(nose.x - tail.x, nose.y - tail.y), heading: Math.atan2(nose.y - tail.y, nose.x - tail.x) };
      },
      tellTilt(advice, lines) { carTiltAdvice = () => advice; estimateLineTiltNear = () => lines; grabSelectionFrame = () => null; },
      selectionBox: () => roi,
      begin(frame, positions = []) {
        workspacePhase = 'exporting';
        backgroundFrame = frame;
        selectionPath = positions;
        return createDriveTracker(1 / 30);
      },
      track: () => driveTrack,
      frameExport: file => exportFrameByFrame(file),
      analyzeSourceFrames, getDriveAnalysis, createAnalyzedDriveReplay, showWorkProgress, draw,
      readEditEffects, applyEditEffects, smokeVolume: () => smokeAmount,
      analysisBackground: () => backgroundFrame,
      preparedVideo: () => preparedMp4,
      async analyzeWith(exporter, { poster = '', driveStart = 0, prepareBackground = async () => ({}) } = {}) {
        const previousExport = analyzeAndExport, previousBackground = buildBackground;
        analyzeAndExport = async () => {
          preparedMp4 = await exporter();
          outputPoster = poster;
          outputDriveStart = driveStart;
        };
        buildBackground = prepareBackground;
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
      updateCameraWork, zoomCropAt, createDriveFrameRenderer, createStillRubber, fadeTrailOut, drawFollowers, drawStrobe,
      bringPreviewIntoView, shiftEffectSettings, showKeptDrive, ownBodies, driveReplayViewer, garage, garageScreen,
      // The garage of a video that was read: what the page holds of it, without reading one.
      standRead({ course, car, background, file, readings }) {
        workspacePhase = 'ready';
        selectedCar = car;
        cachedBackground = { frame: background };
        cachedDriveAnalysis = { car, tilt: groundTiltKey(), frames: new Map() };
        driveTrack = { samples: [{}, {}], replayCourse: course };
        activeEdit = { file };
        replayLiveries.set(course, readings);
        outputSourceStart = 2;
        configureReplay(true, true);
      },
      prepareGarage, keepShownDrive, resetOutput,
      openFile(file) { activeEdit = { file }; },
      keptNow: () => keptDrive?.id ?? null, clockSound: () => replayClockUrl, outputStart: () => outputSourceStart,
      groundTilt: () => ({ key: groundTiltKey(), direction: groundDirection }),
      appendIntro, appendEndCard,
      setCardWordmark(mark) { cardWordmark = mark; },
      setIntro(card) { introOverlay = { card, duration: 1000 }; },
      observe(track, sample) {
        track.lastAnalyzedAt = sample.t;
        sample.index = track.samples.length;
        track.samples.push(sample);
        updateCarEffects(track, sample);
        if (sample.sprite) track.chase.push(sample);
      },
      DriftSmoke, openRealtimeRecorder,
    };
  `;
  runInContext([pageSource, 'Math.random = () => 0;', 'if (mockVideoSource) createVideoSource = () => mockVideoSource;',
    'if (mockEditHistory) createEditHistory = () => mockEditHistory;',
    'if (mockDriveCollection) createDriveCollection = () => mockDriveCollection;',
    'if (savedCourse) savedDriveCourse = () => savedCourse;'].join('\n') + '\n' +
    appSource.replace(/\}\)\(\);\s*$/, hooks + '\n})();'), context);
  return { ...context.app, video: element('video'), overlay: element('overlay'), element, videoUrls,
    downloads, scrollTargets, reads: () => reads, dispatchPointer: (type, event) => windowEvents.get(type)(event) };
}

function carPosition(frame) {
  return [95 + frame * 4, 109];
}

function scene(frame) {
  const pixels = background.slice();
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const [cx, cy] = carPosition(frame);
  for (let y = cy - 29; y <= cy + 29; y++) {
    for (let x = cx - 33; x <= cx + 33; x++) {
      const dx = x - cx, dy = y - cy;
      if (Math.abs(dx * cos + dy * sin) >= 27 || Math.abs(dy * cos - dx * sin) >= 11) continue;
      pixels.set(colors[0], (y * width + x) * 4);
    }
  }
  return { pixels };
}

function start(app) {
  const [x, y] = carPosition(0);
  app.addCar({ x: x - 33, y: y - 28, w: 66, h: 56 }, shape, heading, null);
  return app.begin({ W: width, H: height, p: background, scale: 1 });
}

test('a kept background of another size than the video\'s frames is made again, and one of its own size is used', async () => {
  let saved;
  const mockEditHistory = { async find() { return saved && { id: 'same', record: structuredClone(saved) }; }, async save(file, id, record) { saved = structuredClone(record); return 'same'; } };
  const floor = { W: width, H: height, p: background, noise: new Uint8Array(width * height), scale: 1 };
  let made = 0;
  const make = app => app.analyzeWith(async () => new Blob(['result']), { prepareBackground: async () => { made++; return floor; } });
  const open = async () => {
    const app = createApp({ mockVideoSource: quietSource, mockEditHistory });
    app.video.pixels = background;
    app.listenToTilt(() => {});
    app.listenToMoving({ moves: async () => false });
    await openVideo(app, 'drive.mp4');
    return app;
  };
  const first = await open();
  first.addCar(...tapped);
  await make(first);
  assert.deepEqual([made, saved.background.frame.W], [1, width]);
  for (const [frame, wanted] of [[floor, 1], [{ W: 1, H: 1, p: new Uint8ClampedArray(4), noise: new Uint8Array(1), scale: 1 }, 2]]) {
    saved.background.frame = frame;
    const app = await open();
    await app.element('restoreEdit').onclick();
    await make(app);
    assert.equal(made, wanted);
    // What was made in its place is kept, so that the next time is as any other.
    assert.equal(saved.background.frame.W, width);
  }
});

test('the first page shows every kept drive, and fetches no photo from elsewhere', async () => {
  const photo = 'data:image/jpeg;base64,AA', day = Date.UTC(2026, 0, 2), asked = [], warned = [];
  const all = [{ id: 'far', version: 1, saved: day, duration: 5, photo: 'https://example.com/seen.png' }, { id: 'when', version: 1, saved: 'today', duration: 5, photo },
    { id: 'good', version: 1, saved: day - 1, duration: 65, photo }];
  const indexedDB = { open() {
    const request = { result: { transaction() {
      const transaction = { objectStore: () => ({ getAll: () => ({ result: structuredClone(all) }) }) };
      setTimeout(() => transaction.oncomplete());
      return transaction;
    } } };
    setTimeout(() => request.onsuccess());
    return request;
  } };
  const app = createApp({ indexedDB, warn: (...words) => warned.push(words.join(' ')), mockVideoSource: quietSource, mockEditHistory: noHistory,
    Image: class { set src(address) { asked.push(address); queueMicrotask(() => this.onerror()); } } });
  const wall = Object.assign(app.element('keptDrives'), { hidden: true, children: [], append(...added) { this.children.push(...added); }, replaceChildren() { this.children = []; } });
  await new Promise(resolve => setTimeout(resolve, 20));
  // The frames in the garage.
  assert.deepEqual(asked, [photo, photo]);
  app.element('keptGarage').onclick();
  const [, ...shown] = wall.children;
  assert.deepEqual(shown.map(({ children: [picture, words] }) => [picture.src, words.textContent.split('   ').length]), [['', 2], [photo, 2], [photo, 1]]);
  assert.deepEqual(warned, []);
});

test('a drive on the wall from before its headlamps came up with the lights is opened as it looked', async () => {
  const effects = {}, drive = { id: 'one', samples: [], effects };
  const app = createApp({ mockVideoSource: quietSource, mockEditHistory: noHistory, savedCourse: { duration: 5 }, Image: class {},
    mockDriveCollection: { available: true, list: async () => [], read: async () => drive, choose: async () => {} } });
  for (const [type, lights, pods, set, up] of [['sedan', true, false, undefined, true], ['sedan', true, undefined, undefined, true], ['sedan', false, false, undefined, false],
    ['fd3s', true, false, undefined, false], ['sedan', true, false, true, false], ['180sx', false, true, true, true]]) {
    for (const key of Object.keys(effects)) delete effects[key];
    Object.assign(effects, { replayCarType: type, replayCarLights: lights }, pods !== undefined && { replayCarPods: pods }, set && { replayCarPodsSet: set });
    await app.showKeptDrive('one');
    assert.equal(app.element('replayCarPods').checked, up, `${type} ${lights} ${pods} ${set}`);
  }
  // A car of photos that have them up was shown so without its lights too, until somebody told how they are.
  app.ownBodies.standsUp = id => id === 'own-up';
  for (const [paint, set, up] of [['own-up', undefined, true], ['red', undefined, false], ['own-up', true, false]]) {
    Object.assign(effects, { replayCarType: 'sedan', replayCarLights: false, replayCarPods: false, replayCarPodsSet: set, replayPaintId: paint });
    await app.showKeptDrive('one');
    assert.equal(app.element('replayCarPods').checked, up, `${paint} ${set}`);
  }
  // Folded by hand and kept so, it opens folded, and the pit, where it is the car that is worn already, leaves it so. A car that is
  // chosen there has them up.
  for (const id of ['own-one', 'own-two']) {
    app.ownBodies.card = asked => asked.startsWith('own-') ? { id: asked } : null;
    app.ownBodies.standsUp = asked => asked?.startsWith('own-') ?? false;
    Object.assign(effects, { replayCarPods: false, replayCarPodsSet: true, replayPaintId: id });
    await app.showKeptDrive('one');
    assert.deepEqual([app.readEditEffects().replayPaintId, app.element('replayCarPods').checked], [id, false]);
    app.driveReplayViewer.wearLamps(id);
    assert.equal(app.element('replayCarPods').checked, false, id);
  }
  app.driveReplayViewer.wearLamps('own-one');
  assert.equal(app.element('replayCarPods').checked, true);
});

test('the edit fingerprint uses the whole video and ignores its filename', async () => {
  const hash = runInContext(editHistorySource + '\nhashEditVideo', createContext({}));
  const head = new Uint8Array(4 * 1024 * 1024);
  const original = new File([head, 'a'], 'drive.mp4');
  const renamed = new File([head, 'a'], 'different-name.mp4');
  const changed = new File([head, 'b'], 'drive.mp4');
  const id = await hash(original, webcrypto.subtle);
  assert.equal(await hash(renamed, webcrypto.subtle), id);
  assert.notEqual(await hash(changed, webcrypto.subtle), id);
});

test('the tilt is read from the drive once the car is chosen, under a camera that stands still', async () => {
  const said = [], small = { width: Math.min(200, width) };
  small.height = Math.round(height * small.width / width);
  const shrink = ({ pixels }) => {
    const p = new Uint8ClampedArray(small.width * small.height * 4);
    for (let y = 0; y < small.height; y++) for (let x = 0; x < small.width; x++) {
      const from = (Math.floor((y + .5) * height / small.height) * width + Math.floor((x + .5) * width / small.width)) * 4;
      p.set(pixels.subarray(from, from + 4), (y * small.width + x) * 4);
    }
    return p;
  };
  const drive = Array.from({ length: 12 }, (_, i) => shrink(scene(i)));
  let read = 0, closed = 0;
  const DriftAudio = { async openFrameExport() {
    return { async *frames(count) { for (; read < count; read++) yield { timestamp: read, picture: { p: drive[read % 12] } }; }, async close() { closed++; } };
  } };
  const app = createApp({ DriftAudio, warn: (...words) => said.push(words.join(' ')),
    mockVideoSource: { async open() {}, async seek() {}, async withRestoredPosition() { return false; } },
    mockEditHistory: { async find() {}, async save() {} } });
  app.video.pixels = background;
  const chooser = app.element('file');
  chooser.files = [new File(['video'], 'drive.mp4')];
  await chooser.onchange({ target: chooser });
  app.addCar({ x: 62, y: 81, w: 66, h: 56 }, shape, heading, null);
  for (let i = 0; i < 200 && !closed; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(read, 300);
  assert.equal(closed, 1);
  // Whatever goes wrong in the reading is only said, as the video can be made without it.
  assert.deepEqual(said.filter(words => /tilt/i.test(words)), []);
});

const openVideo = async (app, name) => {
  const chooser = app.element('file'), file = new File([name], name);
  chooser.files = [file];
  await chooser.onchange({ target: chooser });
  return file;
};
const quietSource = { async open() {}, async reset() {}, async seek() {}, async withRestoredPosition(action) { return action(async () => {}); } };
const noHistory = { async find() {}, async save() {} };
const tapped = [{ x: 62, y: 81, w: 66, h: 56 }, shape, heading, null];

test('a video whose camera moves is made with smoke alone, and what was chosen before comes back without it', async () => {
  const app = createApp({ mockVideoSource: quietSource, mockEditHistory: noHistory });
  app.video.pixels = background;
  let moves = true, tilts = 0, made = 0;
  app.listenToMoving({ moves: async () => moves, make: async () => { made++; return new Blob(['result']); } });
  app.listenToTilt(() => tilts++);
  app.element('trailTab').onclick();
  await openVideo(app, 'moving.mp4');
  assert.equal(app.element('movingCamera').checked, true);
  assert.equal(app.element('visualMode').value, 'auto');
  app.addCar(...tapped);
  assert.equal(tilts, 0);
  await app.element('analyze').onclick();
  assert.equal(made, 1);
  app.element('adjustOutput').onclick();
  // Said to stand still after all: the effect is as before, and the tilt is read for the car that is chosen already.
  app.element('movingCamera').checked = false;
  app.element('movingCamera').onchange({ target: app.element('movingCamera') });
  assert.equal(app.element('visualMode').value, 'trail');
  assert.equal(tilts, 1);
  assert.equal(await app.findCarUnderMovingCamera({ x: 1, y: 1 }), null);
  // The next video is asked anew, and one that stands still leaves the effect alone.
  await openVideo(app, 'moving too.mp4');
  assert.equal(app.element('movingCamera').checked, true);
  moves = false;
  await openVideo(app, 'still.mp4');
  assert.equal(app.element('movingCamera').checked, false);
  assert.equal(app.element('visualMode').value, 'trail');
});

test('under a camera said to move, the car is found where it is at the moment that was tapped', async () => {
  const app = createApp({ mockVideoSource: { ...quietSource, async withRestoredPosition(action) {
    const at = app.video.currentTime;
    try { return await action(async time => { app.video.currentTime = time; }); } finally { app.video.currentTime = at; }
  } }, mockEditHistory: noHistory });
  // A floor with something on it to follow.
  const floor = background.map((value, i) => i % 4 === 3 ? 255 : 90 + (Math.imul((i >> 4) % 160 * 7 + (Math.floor(i / width / 16)) * 1013, 2654435761) >>> 26));
  app.video.pixelsForSize = () => {
    const [cx, cy] = carPosition(app.video.currentTime * 30), pixels = floor.slice(), cos = Math.cos(heading), sin = Math.sin(heading);
    for (let y = Math.floor(cy - 29); y <= cy + 29; y++) for (let x = Math.floor(cx - 33); x <= cx + 33; x++) {
      const dx = x - cx, dy = y - cy;
      if (Math.abs(dx * cos + dy * sin) < 27 && Math.abs(dy * cos - dx * sin) < 11) pixels.set(colors[0], (y * width + x) * 4);
    }
    return pixels;
  };
  app.listenToMoving({ moves: async () => false });
  await openVideo(app, 'moving.mp4');
  app.element('movingCamera').checked = true;
  app.element('movingCamera').onchange({ target: app.element('movingCamera') });
  for (const time of [0, 1]) {
    app.video.currentTime = time;
    const [x, y] = carPosition(time * 30), { car } = await app.findCarUnderMovingCamera({ x: x + 6, y: y - 4 });
    assert.ok(car && Math.hypot(car.x - x, car.y - y) < 8, `${time}: ${JSON.stringify(car)}`);
    assert.equal(app.video.currentTime, time);
  }
});

test('a reopened edit keeps what was said of its camera, though it looks otherwise', async () => {
  let saved;
  const app = createApp({ mockVideoSource: quietSource,
    mockEditHistory: { async find() { return saved && { id: 'same', record: structuredClone(saved) }; }, async save(file, id, record) { saved = structuredClone(record); return 'same'; } } });
  app.video.pixels = background;
  let asked = 0;
  app.listenToMoving({ moves: async () => { asked++; return true; }, make: async () => new Blob(['result']) });
  app.listenToTilt(() => {});
  for (const said of [false, true]) {
    saved = null;
    await openVideo(app, 'drive.mp4');
    app.element('movingCamera').checked = said;
    app.element('movingCamera').onchange({ target: app.element('movingCamera') });
    app.addCar(...tapped);
    await app.analyzeWith(async () => new Blob(['result']));
    assert.equal(saved.effects.movingCamera, said);
    await openVideo(app, 'drive.mp4');
    assert.equal(app.element('movingCamera').checked, false);
    asked = 0;
    await app.element('restoreEdit').onclick();
    assert.equal(app.element('movingCamera').checked, said);
    if (!said) assert.equal(await app.findCarUnderMovingCamera({ x: 1, y: 1 }), null);
    assert.equal(asked, 0);
  }
});

test('a video whose camera moves is read once, and followed once for each car', async () => {
  const app = createApp({ mockVideoSource: quietSource, mockEditHistory: noHistory });
  app.video.pixels = background;
  let films = 0, levels = 0, fails = true;
  app.listenToMoving({ moves: async () => true, film: async () => ({ film: ++films }), level: async film => {
    levels++;
    if (fails) throw new Error('lost');
    return { film, level: levels };
  } });
  const file = await openVideo(app, 'moving.mp4');
  app.addCar(...tapped);
  await assert.rejects(app.readMovingDrive({}, file, 300, 30));
  // Another car is chosen then, for which the video is not read again.
  fails = false;
  app.addCar(...tapped);
  const first = await app.readMovingDrive({}, file, 300, 30);
  assert.equal(await app.readMovingDrive({}, file, 300, 30), first);
  assert.deepEqual([films, levels], [1, 2]);
  app.addCar(...tapped);
  assert.notEqual(await app.readMovingDrive({}, file, 300, 30), first);
  assert.deepEqual([films, levels], [1, 3]);
  await app.readMovingDrive({}, file, 600, 60);
  assert.equal(films, 2);
  const other = await openVideo(app, 'other.mp4');
  app.addCar(...tapped);
  await app.readMovingDrive({}, other, 600, 60);
  assert.equal(films, 3);
  // Of a long video only the drive stays in memory.
  await app.readMovingDrive({}, other, 2400, 30);
  await app.readMovingDrive({}, other, 2400, 30);
  assert.equal(films, 4);
  app.addCar(...tapped);
  await app.readMovingDrive({}, other, 2400, 30);
  assert.equal(films, 5);
});

test('a moving camera is heard with the engine and the tires that were asked for, and with neither unless asked', async () => {
  const app = createApp({ DriftAudio: {} }), filmed = new Float32Array(4), asked = [];
  const read = { length: 10, drive: Array.from({ length: 31 }, () => ({ slip: 30, speed: 20 })) };
  const make = heard => app.makeMovingSound({ filmed: heard, work: async (...all) => { asked.push(all); return new ArrayBuffer(8); } }, {}, read, 30, 1.5, .5);
  app.element('movingEngine').value = 'off';
  app.element('movingTires').checked = false;
  assert.equal(await make(filmed), null);
  app.element('movingEngine').value = 'six';
  assert.equal((await make(filmed)).silent, false);
  assert.deepEqual([asked[0][0] === filmed, asked[0][1], asked[0][2]], [true, 'six', null]);
  // A video without sound has no engine, and its tires are heard over silence.
  assert.deepEqual({ ...await make(null) }, { silent: true, sound: null });
  app.element('movingTires').checked = true;
  app.element('smokeColor').value = 'dust';
  assert.ok((await make(null)).sound);
  const [silence, kind, { ground, slide }] = asked[1];
  assert.deepEqual([asked.length, silence.length, kind, ground], [2, 72000, 'off', 'gravel']);
  // The video's own sound starts half a second before its pictures.
  assert.deepEqual([slide[98], slide[100], Math.round(slide[101])], [0, 30, 31]);
});

test('a moving camera tells of sound that could not be made, before anything else but a video without any', () => {
  const app = createApp(), told = (made, done, followed = 1) => app.movingDoneText(made, done, followed);
  // Nothing asked for: as it was before there was any sound to add.
  assert.deepEqual([told(null, 'withAudio'), told(null, 'withAudio', .5), told(null, 'noSourceAudio', .5), told(null, 'audioFailed')],
    ['withAudio', 'movingPartly', 'noSourceAudio', 'audioFailed']);
  // Tires asked for over a video without sound, and they failed: it is not only that the video has no sound.
  assert.deepEqual([told({ failed: true }, 'withAudio', .5), told({ failed: true }, 'noSourceAudio'), told({ failed: true }, 'audioFailed')],
    ['movingSoundFailed', 'movingSoundFailed', 'audioFailed']);
  assert.deepEqual([told({ silent: true, sound: null }, 'noSourceAudio'), told({ silent: true, sound: {} }, 'withAudio', .5), told({ silent: true }, 'audioFailed')],
    ['movingNoEngine', 'movingNoEngine', 'audioFailed']);
  assert.deepEqual([told({ silent: false, sound: {} }, 'withAudio'), told({ silent: false, sound: {} }, 'withAudio', .5)], ['withAudio', 'movingPartly']);
});

test('the tires are on asphalt again once another video is opened', async () => {
  const app = createApp({ mockVideoSource: quietSource, mockEditHistory: noHistory });
  app.video.pixels = background;
  app.listenToMoving({ moves: async () => false });
  await openVideo(app, 'one.mp4');
  app.element('replayTires').checked = true;
  app.element('replayBackdrop').value = 'dirt';
  app.element('replayBackdrop').onchange({ target: app.element('replayBackdrop') });
  assert.equal(app.tireGround(), 'gravel');
  await openVideo(app, 'two.mp4');
  assert.equal(app.tireGround(), 'asphalt');
});

test('a reopened edit restores car and effects, reuses matching analysis, and can start fresh', async () => {
  let saved;
  const history = {
    async find() { return saved && { id: 'same-video', record: structuredClone(saved) }; },
    async save(file, id, record) { saved = structuredClone(record); return 'same-video'; },
  };
  function openApp() {
    const mockVideoSource = { async open() {}, async reset() { app.video.currentTime = 0; },
      async seek(time) { app.video.currentTime = time; },
      async withRestoredPosition(action) {
        const at = app.video.currentTime;
        try { return await action(async time => { app.video.currentTime = time; }); } finally { app.video.currentTime = at; }
      } };
    const app = createApp({ mockVideoSource, mockEditHistory: history, warn: (...words) => { if (/camera/.test(words[0])) assert.fail(words.join(' ')); } });
    app.video.pixels = background;
    return app;
  }
  async function load(app, name) {
    const chooser = app.element('file');
    const file = new File(['same video data'], name);
    chooser.files = [file];
    await chooser.onchange({ target: chooser });
    return file;
  }
  const box = { x: 62, y: 81, w: 66, h: 56 };
  const chooseCar = app => app.addCar(box, shape, heading, null);
  const setTilt = (app, degrees) => {
    const tilt = app.element('groundAngle');
    tilt.value = String(degrees);
    tilt.oninput();
  };
  const floor = { W: width, H: height, p: background, noise: new Uint8Array(width * height), scale: 1 };
  const count = 12;
  let decodes = 0, backgrounds = 0;
  const session = {
    sourceStart: 0,
    async *frames() {
      decodes++;
      for (let i = 0; i < count; i++) yield { timestamp: i / 30, canvas: { ...scene(i), width, height } };
    },
  };
  async function exportEdit(app, file) {
    let frames;
    await app.analyzeWith(async () => {
      frames = await app.getDriveAnalysis(file, session, count, 30);
      return new Blob(['result']);
    }, { prepareBackground: async () => { backgrounds++; return floor; } });
    assert.ok(app.preparedVideo());
    return frames;
  }

  const first = openApp();
  const original = await load(first, 'drive.mp4');
  assert.equal(first.element('previousEdit').hidden, true);
  first.video.currentTime = .5;
  chooseCar(first);
  setTilt(first, 23);
  first.element('trailTab').onclick();
  first.element('trailLen').value = '4';
  first.element('autoZoom').checked = false;
  first.element('onboardCuts').checked = false;
  first.element('tireMarks').checked = true;
  first.element('movingEngine').value = 'rally';
  first.element('movingTires').checked = true;
  const analyzed = await exportEdit(first, original);
  assert.equal(decodes, 1);
  assert.equal(backgrounds, 1);
  assert.ok(saved.analysis && saved.background);
  assert.equal(saved.effects.replayCarSizeChosen, false);
  // The marks are kept under a name of their own, and no longer under the one that was written without asking.
  assert.equal(saved.effects.rubber, true);
  assert.equal('tireMarks' in saved.effects, false);
  const size = first.element('replayCarSize');
  size.value = '100';
  size.oninput();
  assert.equal(saved.effects.replayCarSizeChosen, false);
  await size.onchange();
  assert.equal(saved.effects.replayCarSize, 100);
  assert.equal(saved.effects.replayCarSizeChosen, true);
  size.value = '75';
  size.oninput();
  await size.onchange();
  assert.equal(saved.effects.replayCarSize, 75);
  const realColor = first.element('replayRealColor');
  assert.equal(saved.effects.replayRealColor, false);
  realColor.checked = true;
  await realColor.onchange({ target: realColor });
  assert.equal(saved.effects.replayRealColor, true);
  const lights = first.element('replayCarLights');
  assert.equal(saved.effects.replayCarLights, true);
  lights.checked = false;
  await lights.onchange({ target: lights });
  assert.equal(saved.effects.replayCarLights, false);
  // The lamps of the sedan come up with the lights, and stay up without them until they are folded by hand.
  const pods = first.element('replayCarPods');
  assert.equal(saved.effects.replayCarPods, true);
  for (const up of [false, true, false]) {
    pods.checked = up;
    await pods.onchange({ target: pods });
    assert.deepEqual([saved.effects.replayCarPods, saved.effects.replayCarPodsSet], [up, true]);
  }
  lights.checked = true;
  await lights.onchange({ target: lights });
  assert.deepEqual([pods.checked, saved.effects.replayCarLights, saved.effects.replayCarPods], [true, true, true]);
  lights.checked = false;
  await lights.onchange({ target: lights });
  assert.deepEqual([pods.checked, saved.effects.replayCarLights, saved.effects.replayCarPods], [true, false, true]);
  const carType = first.element('replayCarType');
  carType.value = 'yaris';
  await carType.onchange({ target: carType });
  assert.equal(saved.effects.replayCarType, 'yaris');
  const carKit = first.element('replayCarKit');
  assert.equal(saved.effects.replayCarKit, 'aero');
  carKit.value = 'stock';
  await carKit.onchange({ target: carKit });
  assert.equal(saved.effects.replayCarKit, 'stock');
  const carWing = first.element('replayCarWing');
  assert.equal(saved.effects.replayCarWing, 'own');
  carWing.value = 'duck';
  await carWing.onchange({ target: carWing });
  assert.equal(saved.effects.replayCarWing, 'duck');
  const surroundings = first.element('replayBackdrop');
  assert.equal(saved.effects.replayBackdrop, 'loft');
  surroundings.value = 'wood';
  await surroundings.onchange({ target: surroundings });
  assert.equal(saved.effects.replayBackdrop, 'wood');
  const mat = first.element('replayPitMat');
  assert.equal(saved.effects.replayPitMat, 'echo');
  mat.value = 'mrd';
  await mat.onchange({ target: mat });
  assert.equal(saved.effects.replayPitMat, 'mrd');
  const laid = first.element('replayFloor');
  assert.equal(saved.effects.replayFloor, 'video');
  laid.value = 'track';
  await laid.onchange({ target: laid });
  assert.equal(saved.effects.replayFloor, 'track');
  assert.ok(saved.analysis && saved.background);

  const replay = openApp();
  const renamed = await load(replay, 'renamed.mp4');
  assert.equal(replay.element('previousEdit').hidden, false);
  assert.equal(replay.element('sourceSeek').hidden, true);
  await replay.element('restoreEdit').onclick();
  assert.equal(replay.element('previousEdit').hidden, true);
  assert.deepEqual({ ...replay.selectionBox() }, box);
  assert.equal(replay.video.currentTime, .5);
  assert.equal(replay.element('groundAngle').value, '23');
  assert.equal(replay.element('visualMode').value, 'trail');
  assert.equal(replay.element('trailLen').value, '4');
  assert.equal(replay.element('autoZoom').checked, false);
  assert.equal(replay.element('onboardCuts').checked, false);
  assert.equal(replay.element('tireMarks').checked, true);
  assert.equal(replay.element('movingEngine').value, 'rally');
  assert.equal(replay.element('movingTires').checked, true);
  assert.equal(replay.element('replayCarSize').value, '75');
  assert.equal(replay.element('replayRealColor').checked, true);
  assert.equal(replay.element('replayCarLights').checked, false);
  assert.equal(replay.element('replayCarPods').checked, true);
  assert.equal(replay.element('replayCarType').value, 'yaris');
  assert.equal(replay.element('replayCarKit').value, 'stock');
  assert.equal(replay.element('replayCarWing').value, 'duck');
  assert.equal(replay.element('replayBackdrop').value, 'wood');
  assert.equal(replay.element('replayPitMat').value, 'mrd');
  assert.equal(replay.element('replayFloor').value, 'track');
  assert.equal(replay.element('analyze').disabled, false);
  replay.element('strobeTab').onclick();
  const restored = await exportEdit(replay, renamed);
  assert.deepEqual(structuredClone([...restored]), structuredClone([...analyzed]));
  assert.equal(decodes, 1);
  assert.equal(backgrounds, 1);
  assert.equal(replay.element('replayCarSizeValue').textContent, '75%');

  replay.element('adjustOutput').onclick();
  setTilt(replay, 32);
  await exportEdit(replay, renamed);
  assert.equal(decodes, 2);
  assert.equal(backgrounds, 1);

  await load(replay, 'renamed.mp4');
  await replay.element('startFreshEdit').onclick();
  // Started fresh, the video is made as a new one is: without the marks of the tires, though the edit had them.
  assert.equal(replay.element('tireMarks').checked, false);
  assert.equal(replay.phase(), 'ready');
  assert.equal(replay.selectionBox(), null);
  assert.equal(replay.element('visualMode').value, 'auto');
  assert.equal(replay.element('replayCarSize').value, '100');
  assert.equal(replay.element('replayRealColor').checked, false);
  assert.equal(replay.element('replayCarLights').checked, true);
  assert.equal(replay.element('replayCarType').value, 'sedan');
  assert.equal(replay.element('replayCarKit').value, 'aero');
  assert.equal(replay.element('replayCarWing').value, 'own');
  assert.equal(replay.element('replayBackdrop').value, 'loft');
  assert.equal(replay.element('replayPitMat').value, 'echo');
  assert.equal(replay.element('replayFloor').value, 'video');
  assert.equal(replay.element('analyze').disabled, true);
  chooseCar(replay);
  setTilt(replay, 32);
  await exportEdit(replay, replay.element('file').files[0]);
  assert.equal(decodes, 3);
  assert.equal(backgrounds, 1);

  // Older edits hold only a size: 100% was the untouched default, anything else was chosen.
  for (const [size, shown] of [[100, '自動 100%'], [80, '80%']]) {
    delete saved.effects.replayCarSizeChosen;
    saved.effects.replayCarSize = size;
    await load(replay, 'renamed.mp4');
    await replay.element('restoreEdit').onclick();
    assert.equal(replay.element('replayCarSizeValue').textContent, shown);
  }

  // An edit from before the lights brought the headlamps up holds a no that only the FD3S had asked for. The other cars looked as
  // if theirs were up, and go on so where the lights are on. What was told since then is kept to the letter.
  for (const [type, lights, pods, set, up] of [
    ['sedan', true, false, undefined, true], ['sedan', false, false, undefined, false], ['180sx', true, undefined, undefined, true], ['180sx', false, undefined, undefined, false],
    ['supra', true, false, undefined, true], ['fd3s', true, false, undefined, false], ['fd3s', true, true, undefined, true], ['fd3s', false, true, undefined, true],
    ['sedan', undefined, undefined, undefined, true], ['sedan', true, false, true, false], ['180sx', false, true, true, true], ['fd3s', true, false, true, false]]) {
    Object.assign(saved.effects, { replayCarType: type, replayCarLights: lights, replayCarPods: pods, replayCarPodsSet: set });
    await load(replay, 'renamed.mp4');
    await replay.element('restoreEdit').onclick();
    assert.equal(replay.element('replayCarPods').checked, up, `${type} ${lights} ${pods} ${set}`);
    // Kept again untouched, it is read the same way the next time.
    const { replayCarPods, replayCarPodsSet } = replay.readEditEffects();
    assert.deepEqual([replayCarPods, replayCarPodsSet], type === 'fd3s' && pods === false && !set ? [false, undefined] : [up, true]);
  }

  delete saved.effects.replayCarSize;
  delete saved.effects.onboardCuts;
  delete saved.effects.tireMarks;
  delete saved.effects.movingEngine;
  delete saved.effects.movingTires;
  delete saved.effects.replayRealColor;
  delete saved.effects.replayCarLights;
  // What another page may have written there is not an answer.
  saved.effects.replayCarPods = 'yes';
  delete saved.effects.replayCarType;
  delete saved.effects.replayCarKit;
  delete saved.effects.replayCarWing;
  delete saved.effects.replayBackdrop;
  delete saved.effects.replayPitMat;
  delete saved.effects.replayFloor;
  await load(replay, 'renamed.mp4');
  await replay.element('restoreEdit').onclick();
  assert.equal(replay.element('replayCarSize').value, '100');
  // An edit saved before there was a choice of kit keeps the car it had.
  assert.equal(replay.element('replayCarKit').value, 'aero');
  assert.equal(replay.element('replayCarWing').value, 'own');
  // An edit saved before the cuts existed gets them, as a new video does.
  assert.equal(replay.element('onboardCuts').checked, true);
  // An edit saved before there were marks of the tires was made without them, and is made so again.
  assert.equal(replay.element('tireMarks').checked, false);
  assert.equal(replay.element('movingEngine').value, 'off');
  assert.equal(replay.element('movingTires').checked, false);
  // What an edit says of them under `rubber` is kept, whichever camera it was made with. One saved while they were
  // laid without asking says so under `tireMarks`, and had them only where the camera moves: its video of a still
  // camera, which said the same, had none.
  for (const rubber of [true, false, undefined]) for (const tireMarks of [true, false, undefined]) for (const movingCamera of [true, false]) {
    Object.assign(saved.effects, { movingCamera, tireMarks, rubber });
    if (rubber === undefined) delete saved.effects.rubber;
    await load(replay, 'renamed.mp4');
    await replay.element('restoreEdit').onclick();
    const marked = rubber ?? (movingCamera && tireMarks === true);
    assert.equal(replay.element('tireMarks').checked, marked, `${rubber} ${tireMarks} ${movingCamera}`);
  }
  delete saved.effects.rubber;
  delete saved.effects.movingCamera;
  delete saved.effects.tireMarks;
  await load(replay, 'renamed.mp4');
  await replay.element('restoreEdit').onclick();
  assert.equal(replay.element('replayRealColor').checked, false);
  assert.equal(replay.element('replayCarLights').checked, true);
  assert.equal(replay.element('replayCarPods').checked, false);
  assert.equal(replay.element('replayBackdrop').value, 'loft');
  assert.equal(replay.element('replayPitMat').value, 'echo');
  assert.equal(replay.element('replayFloor').value, 'video');
});

test('an onboard cut replaces the source picture only while it lasts', () => {
  const app = createApp({ autoZoom: false });
  start(app);
  const source = {}, painted = [];
  const ctx = { canvas: { width, height }, save() {}, restore() {}, measureText: () => ({ width: 20 }), fillRect() {}, fillText() {},
    drawImage(image) { if (image === source) painted.push('source'); } };
  // During a cut the video is the cut's to place, and the view in the corner is asked for only outside one.
  const cutaway = { paint(target, time, paintVideo) {
    if (time < 1 || time >= 2) return false;
    painted.push('onboard');
    paintVideo(target, true);
    return true;
  }, paintWipe() { painted.push('corner'); } };
  const renderer = app.createDriveFrameRenderer(cutaway);
  for (const time of [.5, 1.5, 2.5]) renderer.paintRecording(ctx, renderer.prepare(time), { source });
  assert.deepEqual(painted, ['source', 'corner', 'onboard', 'source', 'source', 'corner']);
});

test('the marks of the tires lie on the floor of a still camera: over the video, under the effect, and to the end of the fade', async () => {
  for (const mode of ['auto', 'trail']) {
    const app = createApp({ autoZoom: false });
    start(app);
    app.element(mode + 'Tab').onclick();
    const source = {}, painted = [];
    const ctx = { canvas: { width, height }, save() {}, restore() {}, measureText: () => ({ width: 20 }), fillRect() {}, fillText() {},
      drawImage(image) { painted.push(image === source ? 'source' : 'other'); } };
    ctx.canvas.getContext = () => ctx;
    app.track().rubber = { paint(target, time, from) { painted.push(target === ctx && from ? 'marks' : 'astray'); } };
    const renderer = app.createDriveFrameRenderer();
    renderer.paintRecording(ctx, renderer.prepare(.5), { source });
    assert.deepEqual(painted.slice(0, 2), ['source', 'marks'], mode);
    // The last picture stands while the effect goes, and the marks stay in it.
    painted.length = 0;
    const animate = async (duration, rate, paint) => { paint(0); paint(duration); };
    await app.fadeTrailOut(ctx.canvas, 30, { source, animate, preview: false });
    assert.equal(painted.filter(what => what === 'marks').length, 2, mode);
    assert.equal(painted.includes('astray'), false, mode);
    // Without them nothing is asked of them.
    app.track().rubber = null;
    painted.length = 0;
    renderer.paintRecording(ctx, renderer.prepare(.6), { source });
    assert.equal(painted.includes('marks'), false);
  }
});

test('the marks of a still camera are laid once on a sheet, so that a long slide costs each picture no more than a short one', () => {
  const app = createApp({ autoZoom: false });
  start(app);
  // A car that slides around a ring for three minutes, thirty pictures a second.
  const rate = 30, seconds = 180, ring = i => [width / 2 + Math.cos(i / 40) * 60, height / 2 + Math.sin(i / 40) * 40];
  const track = Array.from({ length: seconds * rate }, (_, i) => {
    const [x, y] = ring(i);
    return { t: i / rate, dark: .3, wide: [x, y - 3, x, y + 3], narrow: [x, y - 2, x, y + 2] };
  });
  const rubber = app.createStillRubber([track], width, height);
  const source = {}, drawn = [];
  const ctx = { canvas: { width, height }, globalCompositeOperation: 'source-over', save() {}, restore() { this.globalCompositeOperation = 'source-over'; },
    drawImage(image, ...at) { drawn.push({ image, at, how: this.globalCompositeOperation }); } };
  // Nothing is laid over the picture before the car has slid.
  rubber.paint(ctx, -1, source);
  assert.equal(drawn.length, 0);
  rubber.paint(ctx, 0.5, source);
  assert.equal(drawn.length, 1);
  assert.equal(drawn[0].how, 'multiply');
  // Only the part of the sheet that holds marks is laid over, at its own place of the picture.
  const [sheet, sx, sy, sw, sh, x, y, w, h] = [drawn[0].image, ...drawn[0].at];
  assert.ok(sw < sheet.width / 2 && sh < sheet.height / 2 && sw > 0 && sh > 0, `${sw} ${sh}`);
  assert.deepEqual([x, y, w, h], [sx, sy, sw, sh].map(value => value * width / sheet.width));
  assert.ok(x <= ring(15)[0] && x + w >= ring(0)[0] && y <= ring(0)[1] - 3 && y + h >= ring(15)[1] + 3, `${x} ${y} ${w} ${h}`);
  // From there on every picture lays the piece or two that are new, and the sheet once: as many in the third minute as in the first.
  const ink = sheet.getContext('2d');
  let fills = 0;
  ink.fill = () => { fills++; };
  const most = { early: 0, late: 0 };
  for (let i = 16; i < seconds * rate; i++) {
    fills = drawn.length = 0;
    rubber.paint(ctx, i / rate, source);
    assert.equal(drawn.length, 1);
    const when = i < 60 * rate ? 'early' : i >= 120 * rate ? 'late' : null;
    if (when) most[when] = Math.max(most[when], fills);
  }
  assert.ok(most.early > 0 && most.early <= 4, String(most.early));
  assert.equal(most.late, most.early);
  // A picture that is drawn twice, as for the view in the corner, lays nothing anew.
  fills = 0;
  rubber.paint(ctx, seconds, source);
  assert.equal(fills, 0);
  // The car that was cut out of the picture is drawn over the marks it drives across.
  const sprite = { canvas: { width: 20, height: 12 }, x: ring(0)[0], y: ring(0)[1], w: 40, h: 24 };
  app.track().samples.push({ t: seconds, sprite });
  drawn.length = 0;
  rubber.paint(ctx, seconds, source);
  assert.equal(drawn.length, 2);
  assert.deepEqual(drawn[1].at, [Math.round(sprite.x - 20), Math.round(sprite.y - 12)]);
  assert.deepEqual([drawn[1].image.width, drawn[1].image.height, drawn[1].how], [40, 24, 'source-over']);
  // One that was found a while ago is not where it was.
  drawn.length = 0;
  rubber.paint(ctx, seconds + 1, source);
  assert.equal(drawn.length, 1);
  rubber.release();
  assert.equal(sheet.width, 0);
});

test('a video of a still camera gets the marks of the tires only where they are asked for, and lets go of them when it ends', async () => {
  const frameCount = 24;
  const make = async (marks, broken = false) => {
    let added = 0;
    const session = {
      sourceStart: 0,
      async *frames(count) { for (let i = 0; i < count; i++) yield { timestamp: i / 30, canvas: { ...scene(i), width, height } }; },
      async addFrame() { if (broken && ++added > 40) throw new Error('writing failed'); },
      async finish() { return new Blob(['video']); }, async close() {},
    };
    const app = createApp({ autoZoom: false, DriftAudio: { openFrameExport: async () => session, addOriginalAudio: async () => null } });
    start(app);
    app.video.duration = frameCount / 30;
    for (const id of ['onboardCuts', 'onboardWipe']) app.element(id).checked = false;
    app.element('tireMarks').checked = marks;
    let held = null, paints = 0;
    const watch = setInterval(() => {
      const rubber = app.track()?.rubber;
      if (!rubber || rubber === held) return;
      held = rubber;
      const paint = rubber.paint;
      rubber.paint = (...given) => { paints++; return paint(...given); };
    }, 0);
    try {
      const done = app.frameExport(new File(['video'], 'drive.mp4'));
      if (broken) await assert.rejects(done, /writing failed/);
      else assert.equal(await done, true);
    } finally { clearInterval(watch); }
    return { app, held, paints };
  };
  const marked = await make(true);
  assert.ok(marked.app.track().replayCourse);
  // The pictures of the drive are given to them.
  assert.ok(marked.held && marked.paints > 0, String(marked.paints));
  assert.equal(marked.app.track().rubber, null);
  const plain = await make(false);
  assert.ok(plain.app.track().replayCourse);
  assert.equal(plain.held, null);
  assert.equal(plain.app.track().rubber ?? null, null);
  // A video that fails on the way lets go of them as well.
  const failed = await make(true, true);
  assert.ok(failed.held);
  assert.equal(failed.app.track().rubber, null);
});

test('fast analysis skips duplicate decoded frames and replays corrected observations without retaining sprites', async () => {
  const app = createApp();
  start(app);
  const previousTrack = app.track();
  const frameCount = 24;
  let finalCanvas;
  const progress = app.element('analysisProgress');
  const progressBar = app.element('analysisProgressBar');
  const progressPercent = app.element('analysisProgressPercent');
  const decoder = {
    async *frames(count, dimensions) {
      assert.equal(progress.hidden, false);
      assert.equal(app.element('workProgressLabel').textContent, '車体を追跡中');
      assert.equal(progressBar.value, 50);
      assert.equal(count, frameCount);
      assert.equal(dimensions.canvas, false);
      assert.equal(dimensions.picture.width, Math.min(640, width));
      assert.equal(dimensions.picture.height, Math.round(height * dimensions.picture.width / width));
      for (let index = 0; index < count; index++) {
        if (index > 0) {
          assert.ok(progressBar.value > 0 && progressBar.value < 100);
          assert.ok(Math.abs(progressBar.value - (50 + .46 * parseFloat(progressPercent.textContent))) < 1e-9);
        }
        const frame = index === 8 ? 7 : index;
        finalCanvas = { ...scene(frame), width, height };
        yield { timestamp: frame / 30, canvas: finalCanvas };
      }
    },
  };
  const analysis = await app.analyzeSourceFrames(decoder, frameCount, 30);
  assert.equal(progress.hidden, false);
  assert.equal(app.track(), previousTrack);
  assert.equal(analysis.size, frameCount - 1);
  assert.equal(analysis.has(8), false);
  assert.ok([...analysis.values()].every(entry => !('rotationPatch' in entry)));
  const measured = [...analysis.values()].filter(entry => Number.isFinite(entry.correction?.angle));
  assert.ok(measured.length > 10);
  assert.ok(measured.every(entry => entry.sample.sprite === null));
  assert.ok(measured.some(entry => Number.isFinite(entry.correction.previousAngle)));

  const replay = app.createAnalyzedDriveReplay(analysis);
  const readings = app.track().replayCourse.referenceReadings;
  let appliedToMotion = false;
  for (let i = 0; i < frameCount; i++) {
    replay(i, i / 30, scene(i));
    if (analysis.has(i)) {
      const angle = readings.get(i / 30)?.reference ?? null;
      assert.equal(app.track().driftReading.angle, angle);
      if (Number.isFinite(angle) && app.track().motion.movingWithConfidence) {
        assert.equal(app.track().motion.degrees, Math.abs(angle));
        appliedToMotion = true;
      }
    }
  }
  assert.equal(appliedToMotion, true);
  const rendered = app.track().samples;
  assert.equal(rendered.length, [...analysis.values()].filter(entry => entry.sample).length);
  assert.ok(measured.some(({ sample, correction }) => readings.get(sample.t)?.reference !== correction.angle));
  for (const { sample } of measured) {
    assert.equal(rendered[sample.index].drift, readings.get(sample.t)?.reference ?? null);
    assert.equal(rendered[sample.index].angleObservation.raw, sample.angleObservation.raw);
    assert.ok(rendered[sample.index].sprite?.canvas);
  }

  const lastProgress = progressBar.value;
  const brokenDecoder = {
    async *frames() {
      assert.equal(progress.hidden, false);
      assert.equal(progressBar.value, lastProgress);
      throw new Error('decode failed');
    },
  };
  await assert.rejects(app.analyzeSourceFrames(brokenDecoder, frameCount, 30), /decode failed/);
  assert.equal(progress.hidden, false);
});

test('a drive is read the same with a broad shade beside the car', () => {
  const read = shaded => {
    const app = createApp();
    const [x0, y0] = carPosition(0);
    app.setGroundAngle(20, true, 0);
    app.addCar({ x: x0 - 33, y: y0 - 28, w: 66, h: 56 }, shape, heading, null);
    app.layBox();
    const track = app.begin({ W: width, H: height, p: background, noise: new Uint8Array(width * height), scale: 1 });
    for (let frame = 0; frame < 12; frame++) {
      const { pixels } = scene(frame), [cx, cy] = carPosition(frame);
      for (let y = cy - 26; shaded && y < cy + 26; y++) for (let x = cx - 30; x < cx; x++) {
        const at = (y * width + x) * 4;
        if (pixels[at] === background[at] && pixels[at + 1] === background[at + 1]) for (let i = 0; i < 3; i++) pixels[at + i] *= .6;
      }
      track(frame / 30, { pixels, width, height });
    }
    return app.track().samples.map(sample => sample.angleObservation?.axis);
  };
  const plain = read(false), shaded = read(true);
  assert.ok(plain.filter(Number.isFinite).length >= 10, plain.join());
  plain.forEach((axis, i) => {
    if (Number.isFinite(axis)) assert.ok(Math.abs(axis - shaded[i]) <= 3, `frame ${i}: ${axis} and ${shaded[i]}`);
  });
});

test('the lines of the floor settle the tilt that the whole drive points to, and it is read again only on another', async () => {
  for (const [lines, expected, expectedPasses] of [
    [{ angle: 42, direction: 5, exact: true }, [42, 5], 1],
    [{ angle: 45, direction: 5, exact: true }, [45, 5], 2],
    [null, [37, 0], 2],
  ]) {
    const app = createApp();
    start(app);
    app.setGroundAngle(42, true, 5);
    app.tellTilt({ degrees: 37, direction: 0 }, lines);
    let passes = 0;
    const session = { sourceStart: 0, async *frames(count) {
      passes++;
      for (let i = 0; i < count; i++) yield { timestamp: i / 30, canvas: { ...scene(i), width, height } };
    } };
    await app.getDriveAnalysis({}, session, 12, 30);
    assert.deepEqual([Number(app.element('groundAngle').value), app.groundTilt().direction], expected);
    assert.equal(passes, expectedPasses);
  }
});

test('a repeat export reuses completed analysis until a tracking input changes', async () => {
  const app = createApp();
  start(app);
  const file = {};
  let passes = 0;
  const decoder = {
    sourceStart: 0,
    async *frames(count) {
      passes++;
      for (let i = 0; i < count; i++) yield { timestamp: i / 30, canvas: { ...scene(i), width, height } };
    },
  };
  const analyze = (original = file, session = decoder, rate = 30) => app.getDriveAnalysis(original, session, 12, rate);
  const first = await analyze();
  app.createAnalyzedDriveReplay(first);
  const course = app.track().replayCourse;
  assert.ok(course);
  app.element('visualMode').value = 'strobe';
  app.element('autoZoom').checked = false;
  assert.equal(await analyze(), first);
  app.createAnalyzedDriveReplay(first);
  assert.equal(app.track().replayCourse, course);
  assert.equal(passes, 1);

  const tilt = app.element('groundAngle');
  tilt.value = '15';
  tilt.oninput();
  const tilted = await analyze();
  assert.notEqual(tilted, first);
  assert.equal(await analyze(), tilted);
  start(app);
  assert.notEqual(await analyze(), tilted);
  assert.equal(passes, 3);

  const otherFile = {};
  await analyze(otherFile);
  await analyze(otherFile, decoder, 24);
  const newGrid = { ...decoder, sourceStart: .1 };
  await analyze(otherFile, newGrid, 24);
  assert.equal(passes, 6);

  const broken = { sourceStart: .2, async *frames() { throw new Error('decode failed'); } };
  await assert.rejects(analyze(otherFile, broken, 24), /decode failed/);
  await analyze(otherFile, { ...decoder, sourceStart: .2 }, 24);
  assert.equal(passes, 7);
});

test('the progress of making a video goes from preparing to drawing to finishing', () => {
  const app = createApp();
  const title = app.element('workProgressLabel');
  const panel = app.element('analysisProgress');
  const bar = app.element('analysisProgressBar');
  panel.setAttribute = (name, value) => { panel[name] = value; };
  const attributes = {};
  for (const id of ['strobeTab', 'chaseTab']) {
    app.element(id).setAttribute = (name, value) => { attributes[id] = value; };
  }
  assert.equal(app.element('analyzeEffect').textContent, '白煙で作成');
  app.showWorkProgress('preparingBackground', 60, 'prepare', 0, 25);
  assert.equal(title.textContent, '背景を準備中');
  assert.equal(bar.value, 15);
  assert.equal(panel['data-stage'], 'prepare');
  app.showWorkProgress('trackingCar', 0, 'prepare', 50, 96);
  assert.equal(bar.value, 50);
  app.showWorkProgress('creatingVideo');
  assert.equal(bar.value, 50);

  app.showWorkProgress('drawingEffects', 0, 'draw');
  assert.equal(panel['data-stage'], 'draw');
  assert.equal(bar.value, 100);
  assert.equal(app.element('visualMode').value, 'auto');
  app.element('strobeTab').textContent = 'ストロボ';
  app.element('strobeTab').onclick();
  assert.equal(app.element('visualMode').value, 'strobe');
  assert.equal(attributes.strobeTab, 'true');
  assert.equal(app.element('strobeTab').tabIndex, 0);
  assert.equal(app.element('analyzeEffect').textContent, 'ストロボで作成');
  app.element('chaseTab').onclick();
  assert.equal(attributes.chaseTab, 'true');
  assert.equal(attributes.strobeTab, 'false');

  app.showWorkProgress('finishingVideo', null, 'finish');
  assert.equal(app.element('analysisProgressPercent').hidden, true);
  assert.equal(panel['data-stage'], 'finish');
  assert.equal(bar.value, 200);
});

test('switching languages updates existing labels and saves the choice', () => {
  const stored = new Map();
  const localStorage = { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value) };
  const app = createApp({ localStorage });
  const language = app.element('uiLanguage');
  const title = app.element('workProgressLabel');
  const save = app.element('save');
  save.setAttribute('data-i18n', 'save');
  app.showWorkProgress('drawingEffects', 25, 'draw');
  assert.equal(title.textContent, '演出を描画中');

  language.value = 'en';
  language.onchange();
  assert.equal(title.textContent, 'Rendering effects');
  assert.equal(save.textContent, 'Save video');
  assert.equal(createApp({ localStorage }).element('uiLanguage').value, 'en');

  language.value = 'ja';
  language.onchange();
  assert.equal(title.textContent, '演出を描画中');
  assert.equal(save.textContent, '動画を保存');
});

test('the video viewer distinguishes a tap from a drag and restores selection on cancellation', async () => {
  const app = createApp();
  app.video.pixels = scene(0).pixels;
  app.addCar({ x: 40, y: 40, w: 60, h: 30 }, shape, heading, null);
  const confirmed = app.selectionBox();
  const taps = [], captures = [];
  app.setTapDetector(point => { taps.push({ ...point }); });
  app.element('box').setPointerCapture = id => captures.push(id);
  const gesture = (clientX, clientY, pointerId = 1) => ({ clientX, clientY, pointerId, isPrimary: true, button: 0 });

  app.element('box').onpointerdown(gesture(97, 105));
  app.dispatchPointer('pointermove', gesture(93, 108));
  assert.equal(taps.length, 0);
  app.dispatchPointer('pointerup', gesture(93, 108));
  assert.deepEqual(taps, [{ x: 97, y: 105 }]);
  assert.equal(app.selectionBox(), confirmed);

  app.element('box').onpointerdown(gesture(130, 135));
  app.dispatchPointer('pointermove', gesture(60, 82));
  assert.deepEqual({ ...app.selectionBox() }, { x: 60, y: 82, w: 70, h: 53 });
  app.dispatchPointer('pointercancel', gesture(60, 82, 2));
  assert.deepEqual({ ...app.selectionBox() }, { x: 60, y: 82, w: 70, h: 53 });
  app.dispatchPointer('pointercancel', gesture(60, 82));
  assert.equal(app.selectionBox(), confirmed);

  app.element('box').onpointerdown(gesture(130, 135));
  app.dispatchPointer('pointerup', gesture(60, 82));
  assert.deepEqual({ ...app.selectionBox() }, { x: 60, y: 82, w: 70, h: 53 });
  assert.equal(taps.length, 1);
  assert.deepEqual(captures, [1, 1, 1]);

  app.element('box').setPointerCapture = () => { throw new Error('Pointer capture unavailable'); };
  app.element('box').onpointerdown(gesture(100, 100));
  app.dispatchPointer('pointermove', gesture(65, 75));
  // The previous release was lost. A fresh tap still starts detection.
  app.element('box').onpointerdown(gesture(110, 105, 3));
  app.dispatchPointer('pointerup', gesture(110, 105, 3));
  assert.deepEqual(taps.at(-1), { x: 110, y: 105 });
  assert.deepEqual({ ...app.selectionBox() }, { x: 60, y: 82, w: 70, h: 53 });

  app.element('box').onpointerdown(gesture(35, 58));
  app.dispatchPointer('pointerup', gesture(-10, 100));
  assert.deepEqual({ ...app.selectionBox() }, { x: 0, y: 58, w: 35, h: 42 });
});

test('mouse-only drags commit the drawn rectangle without running tap detection', async () => {
  const app = createApp();
  app.video.pixels = scene(0).pixels;
  app.addCar({ x: 40, y: 40, w: 60, h: 30 }, shape, heading, null);
  const viewer = app.element('box');
  app.setTapDetector(() => assert.fail('a drag must not start tap detection'));
  const start = { clientX: 58, clientY: 77, button: 0, timeStamp: 1 };
  const end = { clientX: 139, clientY: 142, button: 0, timeStamp: 10 };
  const expected = { x: 58, y: 77, w: 81, h: 65 };
  viewer.onmousedown(start);
  app.dispatchPointer('mousemove', end);
  assert.deepEqual({ ...app.selectionBox() }, expected);
  await app.dispatchPointer('mouseup', end);
  await viewer.onclick({ ...end, timeStamp: 11 });
  assert.deepEqual({ ...app.selectionBox() }, expected);
  assert.equal(app.element('analyze').disabled, false);

  viewer.onpointerdown({ ...end, pointerId: 2, pointerType: 'mouse' });
  viewer.onmousedown(end);
  await app.dispatchPointer('mouseup', { ...start, clientX: 50, timeStamp: 30 });
  assert.deepEqual({ ...app.selectionBox() }, { ...expected, x: 50, w: 89 });
});

test('a click by itself selects the car and waits for an in-progress seek', async () => {
  let finishSeek;
  const app = createApp({ mockVideoSource: { seek: () => new Promise(resolve => { finishSeek = resolve; }) } });
  app.addCar({ x: 40, y: 40, w: 60, h: 30 }, shape, heading, null);
  const taps = [];
  app.setTapDetector(point => { taps.push({ ...point }); });
  const viewer = app.element('box');
  const click = { clientX: 95, clientY: 110, pointerId: 1, button: 0, timeStamp: 1000 };
  app.video.seeking = true;
  const pending = viewer.onclick(click);
  assert.equal(taps.length, 0);
  assert.match(app.element('setupStatus').textContent, /表示でき次第/);
  app.video.seeking = false;
  finishSeek();
  await pending;
  assert.deepEqual(taps, [{ x: 95, y: 110 }]);

  viewer.onpointerdown(click);
  await app.dispatchPointer('pointerup', { ...click, timeStamp: 1010 });
  await viewer.onclick({ ...click, timeStamp: 1011 });
  assert.equal(taps.length, 2);
});

test('the source slider moves the selection frame without requiring a new video', async () => {
  const mockVideoSource = {
    async open() {},
    async reset() { app.video.currentTime = 0; },
    async seek(time) { app.video.currentTime = time; },
    async withRestoredPosition(work) {
      const start = app.video.currentTime;
      try { await work(time => this.seek(time)); }
      finally { await this.seek(start); }
    },
  };
  let measuring = false;
  let snapshot, snapshotTime, frozenPreviewDraws = 0;
  const app = createApp({ mockVideoSource, onCanvasDraw(canvas, source) {
    if (!measuring) return;
    if (source === app.video && !snapshot) {
      snapshot = canvas;
      snapshotTime = app.video.currentTime;
    }
    if (canvas === app.overlay.getContext().canvas && source === snapshot) frozenPreviewDraws++;
  } });
  app.video.pixels = background;
  // The steps say what to do next: choose a video, tap the car, then draw.
  const steps = () => ['stepChoose', 'stepTap', 'stepDraw'].map(id =>
    app.element(id).ariaCurrent === 'step' ? 'now' : app.element(id).className || 'later');
  const file = app.element('file');
  file.files = [{ name: 'drive.mp4', size: 20 }];
  await file.onchange({ target: file });
  assert.deepEqual(steps(), ['done', 'now', 'later']);
  assert.equal(app.element('setupSteps').hidden, false);
  const slider = app.element('sourceTime');
  assert.equal(slider.disabled, false);
  assert.equal(app.element('sourceSeek').hidden, false);
  slider.value = '2.5';
  slider.oninput({ target: slider });
  assert.equal(app.video.currentTime, 2.5);
  assert.equal(app.element('sourceTimeValue').textContent, '0:02.5');
  assert.equal(app.element('setupStatus').textContent, '車体の中央をタップしてください。');

  app.addCar({ x: 110, y: 80, w: 66, h: 56 }, shape, heading, null);
  assert.equal(app.element('analyze').disabled, false);
  assert.deepEqual(steps(), ['done', 'done', 'now']);
  assert.equal(app.element('setupStatus').textContent, '車体を選択しました。');
  slider.value = '3';
  slider.oninput({ target: slider });
  assert.match(app.element('setupStatus').textContent, /選び直せます/);
  slider.value = '2.5';
  slider.oninput({ target: slider });
  assert.equal(app.element('setupStatus').textContent, '車体を選択しました。');
  measuring = true;
  await app.analyzeWith(async () => {
    assert.equal(app.video.currentTime, 0);
    assert.equal(app.element('setupSteps').hidden, true);
    assert.equal(app.element('sourceSeek').hidden, true);
    assert.equal(snapshotTime, 2.5);
    const draws = frozenPreviewDraws;
    app.draw();
    assert.equal(frozenPreviewDraws, draws + 1);
    app.showWorkProgress('drawingEffects', 0, 'draw');
    app.draw();
    assert.equal(frozenPreviewDraws, draws + 1);
    return new Blob(['result']);
  });
  assert.equal(snapshot.width, 0);
  assert.equal(app.video.currentTime, 2.5);
  assert.equal(slider.value, '2.5');
  app.element('adjustOutput').onclick();
  assert.equal(app.element('sourceSeek').hidden, false);
  assert.match(app.element('setupStatus').textContent, /この設定で作り直す/);
});

test('reverse search follows a later selection back to the start of the clip', () => {
  const { createReverseCarSearch, selectionPositionAt } = runInContext(
    trackingSource + spriteSource + '\n({ createReverseCarSearch, selectionPositionAt })', createContext({}));
  function frame(index) {
    const p = index === 33 ? background.slice() : scene(index).pixels;
    if (index === 33) {
      const [cx, cy] = carPosition(index);
      for (let y = cy - 10; y <= cy + 10; y++) {
        for (let x = cx - 10; x <= cx + 10; x++) p.set(colors[0], (y * width + x) * 4);
      }
    }
    return { W: width, H: height, scale: 1, p };
  }
  const [x, y] = carPosition(60);
  const seed = { t: 2, x, y, n: 0 };
  const box = { x: x - 33, y: y - 28, w: 66, h: 56 };
  const locate = createReverseCarSearch(seed, { box, shape }, { ...frame(0), p: background });
  const observations = [seed];
  locate(frame(60), 2);
  for (let index = 57; index >= 0; index -= 3) {
    const point = locate(frame(index), index / 30);
    assert.ok(point && Math.abs(point.x - carPosition(index)[0]) < 10, `frame ${index}: ${point?.x}`);
    if (index === 33) assert.equal(point.heading, undefined);
    observations.push(point);
  }
  observations.reverse();
  const between = selectionPositionAt(observations, 1 / 30);
  assert.ok(Math.abs(between.x - carPosition(1)[0]) < 10);
  assert.equal(selectionPositionAt(observations.slice(5), 0), null);

  const parkedFrame = frame(60);
  const throughStop = createReverseCarSearch(seed, { box, shape }, parkedFrame);
  throughStop(parkedFrame, 2);
  for (let index = 1; index <= 8; index++) {
    const point = throughStop(parkedFrame, 2 - index / 10);
    assert.equal(point?.x, x);
    assert.equal(point?.y, y);
  }
});

test('white smoke starts before a later selection even when the reverse guide is missing', () => {
  const app = createApp({ autoZoom: false });
  const anchorFrame = 36;
  const [x, y] = carPosition(anchorFrame);
  const t = anchorFrame / 30;
  const selectedHeading = -.84;
  app.video.currentTime = t;
  app.addCar({ x: x - 33, y: y - 28, w: 66, h: 56 }, shape, selectedHeading, null);
  const trackFrame = app.begin({ W: width, H: height, p: background, scale: 1 }, [
    { t, x, y, n: 0, heading: selectedHeading },
  ]);
  const track = app.track();
  for (let index = 0; index < anchorFrame - 3; index++) trackFrame(index / 30, scene(index));
  assert.ok(track.samples.some(sample => sample.t < .3 && Number.isFinite(sample.drift)));
  assert.ok(track.smoke.puffs.some(puff => puff.kind === 'white' && puff.t < t - .1));
});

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
  const track = { shape, box: { x: 62, y: 81, w: 66, h: 56 }, samples: [] };
  const makeFrame = index => ({ ...reference, p: scene(index).pixels });
  const first = createObserver(track, 1 / 30);
  const second = createObserver(track, 1 / 30);
  assert.equal(first(makeFrame(0)), null);
  assert.equal(second(makeFrame(1)), null);
  assert.ok(first(makeFrame(1)));
  assert.equal(second(makeFrame(1)), null);
});

test('the car front stays locked through a full turn and across sideways travel', () => {
  const createCarOrientation = runInContext(trackingSource + '\ncreateCarOrientation', createContext({}));
  const orient = createCarOrientation(0);
  // The initial rectangle points along a line. Stable movement chooses its negative end as the front.
  for (let index = 0; index < 5; index++) {
    const pose = orient({ heading: 0 }, Math.PI, index / 30);
    assert.equal(pose.drift, index < 4 ? null : 0);
  }
  for (let index = 1; index <= 128; index++) {
    const turn = index * Math.PI / 64;
    const axis = ((turn + Math.PI / 2) % Math.PI) - Math.PI / 2;
    const t = (4 + index) / 30;
    const angle = index % 2 ? 88 : 92;
    const pose = orient({ heading: axis }, Math.PI + turn - angle * Math.PI / 180, t);
    assert.ok(Math.cos(pose.heading - (Math.PI + turn)) > .999);
    assert.ok(Math.abs(pose.drift - angle) < 1e-7);
  }
});

test('drift angle bridges short rectangle dropouts but stays absent without enough evidence', () => {
  const createCarOrientation = runInContext(trackingSource + '\ncreateCarOrientation', createContext({}));
  const orient = createCarOrientation(0);
  for (let i = 0; i < 10; i++) assert.equal(orient({ heading: 0 }, Math.PI / 2, i / 30).drift, null);
  for (let i = 10; i <= 14; i++) {
    orient(i === 12 ? null : { heading: 0 }, -55 * Math.PI / 180, i / 30);
  }
  assert.equal(orient(null, 0, 15 / 30).drift, 0);
  assert.equal(orient({ heading: Math.PI / 2 }, 0, 16 / 30).drift, 0);
  assert.equal(orient({ heading: 0 }, undefined, 17 / 30).drift, null);
  assert.ok(Math.abs(orient({ heading: 0 }, -.5, 18 / 30).drift - .5 * 180 / Math.PI) < 1e-7);
  assert.equal(orient(null, 0, .8).drift, null);
  const recovered = orient({ heading: 0 }, -Math.PI / 2, 1);
  assert.ok(Math.abs(recovered.drift - 90) < 1e-7, 'a longer dropout keeps the established front through a side slip');
  assert.equal(orient({ heading: 0 }, Math.PI, 1.8).drift, null, 'a long gap requires fresh evidence');
});

test('the front corrects sustained reversed alignment across the signed angle wrap', () => {
  const createCarOrientation = runInContext(trackingSource + '\ncreateCarOrientation', createContext({}));
  const orient = createCarOrientation(0);
  for (let i = 0; i <= 5; i++) orient({ heading: 0 }, 0, i / 30);

  for (let i = 6; i <= 12; i++) {
    const pose = orient({ heading: 0 }, Math.PI - .2, i / 30);
    assert.ok(Math.cos(pose.heading) > .999, 'brief reverse alignment does not flip the front');
  }
  orient({ heading: 0 }, -.1, 13 / 30);

  let corrected;
  for (let i = 14; i <= 32; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const pose = orient({ heading: 0 }, Math.PI + side * .35, i / 30);
    if (Math.cos(pose.heading) < -.999) {
      corrected ??= i;
      assert.ok(Math.abs(pose.drift + side * .35 * 180 / Math.PI) < 1e-7);
    }
  }
  assert.ok(corrected >= 26 && corrected <= 27);
});

test('an agreeing projected short edge corrects the front early only when motion clearly favors it', () => {
  const createCarOrientation = runInContext(trackingSource + '\ncreateCarOrientation', createContext({}));
  const orient = createCarOrientation(0);
  for (let i = 0; i <= 5; i++) orient({ heading: 0 }, Math.PI, i / 30);

  // A near-sideways ground direction cannot flip the front even if perspective favors one end on screen.
  for (let i = 6; i <= 10; i++) {
    const pose = orient({ heading: 0 }, Math.PI / 2, i / 30, .9);
    assert.ok(Math.cos(pose.heading) < -.999);
  }
  const travel = Math.acos(.36);
  for (let i = 11; i <= 13; i++) {
    // Equivalent rectangle axes can wrap by π without the two physical short edges changing.
    const wrapped = i % 2 === 0;
    const pose = orient({ heading: wrapped ? Math.PI : 0 }, travel, i / 30, wrapped ? -.58 : .58);
    if (i < 13) assert.ok(Math.cos(pose.heading) < -.999);
    else assert.ok(Math.abs(pose.drift + travel * 180 / Math.PI) < 1e-7);
  }
});

test('projected short-edge agreement confirms the initial front during a deeper drift', () => {
  const createCarOrientation = runInContext(trackingSource + '\ncreateCarOrientation', createContext({}));
  const corrected = createCarOrientation(0);
  const uncorrected = createCarOrientation(0);
  const disagreement = createCarOrientation(0);
  const travel = Math.acos(-.36);
  for (let i = 0; i <= 5; i++) {
    const t = i / 30;
    const pose = corrected({ heading: 0 }, travel, t, -.58);
    assert.equal(pose.frontValid, i >= 4);
    if (pose.frontValid) assert.ok(Math.cos(pose.heading) < -.999);
    assert.equal(uncorrected({ heading: 0 }, travel, t).frontValid, false);
    assert.equal(disagreement({ heading: 0 }, travel, t, .58).frontValid, false);
  }
});

test('ground projection rejects misordered corners and round-trips a slanted floor', () => {
  const createGroundProjection = runInContext(perspectiveSource + '\ncreateGroundProjection', createContext({}));
  const corners = [{ x: 130, y: 30 }, { x: 510, y: 50 }, { x: 615, y: 215 }, { x: 20, y: 210 }];
  assert.equal(createGroundProjection([corners[0], corners[2], corners[1], corners[3]], 1.5), null);
  const projection = createGroundProjection(corners, 1.5);
  const first = projection.toGround(corners[0].x, corners[0].y);
  const third = projection.toGround(corners[2].x, corners[2].y);
  assert.ok(Math.hypot(first.x, first.y) < 1e-8);
  assert.ok(Math.abs(third.x / third.y - 1.5) < 1e-8);
  for (const { x, y } of [...corners, { x: 245, y: 170 }]) {
    const ground = projection.toGround(x, y);
    const image = projection.toImage(ground.x, ground.y);
    assert.ok(Math.hypot(x - image.x, y - image.y) < 1e-8);
  }
});

test('sparse ground correction recovers the drift angle from a foreshortened car mask', () => {
  const { createGroundProjection, createGroundOrientation, fitGroundRectangle } = runInContext(
    [trackingSource, perspectiveSource, '({ createGroundProjection, createGroundOrientation, fitGroundRectangle })'].join('\n'),
    createContext({}));
  const projection = createGroundProjection([{ x: 170, y: 24 }, { x: 510, y: 30 },
    { x: 610, y: 220 }, { x: 14, y: 204 }], 1.5);
  const origin = projection.toImage(285, 380);
  const nose = projection.toImage(315, 380);
  const orient = createGroundOrientation(projection, {
    box: { x: origin.x - 15, y: origin.y - 15, w: 30, h: 30 },
    shape: { length: 2 * Math.hypot(nose.x - origin.x, nose.y - origin.y) },
    heading: Math.atan2(nose.y - origin.y, nose.x - origin.x),
  });

  let result;
  for (let index = 0; index <= 22; index++) {
    const x = 285 + index * 6, y = 380;
    const heading = Math.min(Math.PI / 3, Math.max(0, (index - 7) * .12));
    const image = projection.toImage(x, y);
    const sprite = { ...image, w: 80, h: 80 };
    const p = new Uint8Array(sprite.w * sprite.h);
    for (let py = 0; py < sprite.h; py++) {
      for (let px = 0; px < sprite.w; px++) {
        const ground = projection.toGround(image.x - 40 + px + .5, image.y - 40 + py + .5);
        const dx = ground.x - x, dy = ground.y - y;
        if (Math.abs(dx * Math.cos(heading) + dy * Math.sin(heading)) < 30 &&
            Math.abs(dy * Math.cos(heading) - dx * Math.sin(heading)) < 9) p[py * sprite.w + px] = 1;
      }
    }
    const mask = { w: sprite.w, h: sprite.h, p };
    result = orient(sprite, mask, image, index / 30);
    if (index === 22) {
      const rectangle = fitGroundRectangle(sprite, mask, projection, {});
      assert.ok(Math.abs(rectangle.heading - heading) < .13);
    }
  }
  assert.equal(result.frontValid, true);
  assert.ok(Math.abs(result.drift - 60) < 8, String(result.drift));
  assert.equal(result.corners.length, 4);
});

test('a car filmed from low down is read as a box, not as a flat shape stretched away from the camera', () => {
  const { groundGuideForTilt, createGroundProjection, fitGroundRectangle, fitCarBox, measureCarBox } = runInContext(
    [trackingSource, perspectiveSource, '({ groundGuideForTilt, createGroundProjection, fitGroundRectangle, fitCarBox, measureCarBox })'].join('\n'),
    createContext({}));
  const W = 832, H = 348, guide = groundGuideForTilt(W, H, 60);
  const projection = createGroundProjection(guide.corners, guide.ratio, guide.eye);
  const { eye } = projection;
  const length = 120, breadth = length * .46, tall = length * .28;
  // Paint a car-sized block standing on the floor by sending points all through it to the picture.
  function film(imageX, imageY, heading) {
    const center = projection.toGround(imageX, imageY);
    const sprite = { x: imageX, y: imageY - 8, w: 120, h: 96 }, mask = { w: 120, h: 96, p: new Uint8Array(120 * 96) };
    const cos = Math.cos(heading), sin = Math.sin(heading);
    for (let along = -.5; along <= .5; along += .02) for (let across = -.5; across <= .5; across += .04) for (let up = 0; up <= 1; up += .1) {
      const x = center.x + along * length * cos - across * breadth * sin, y = center.y + along * length * sin + across * breadth * cos;
      const lift = eye.height / (eye.height - up * tall);
      const seen = projection.toImage(eye.x + (x - eye.x) * lift, eye.y + (y - eye.y) * lift);
      const column = Math.floor(seen.x - (sprite.x - sprite.w / 2)), row = Math.floor(seen.y - (sprite.y - sprite.h / 2));
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) {
        if (column + dx >= 0 && row + dy >= 0 && column + dx < mask.w && row + dy < mask.h) mask.p[(row + dy) * mask.w + column + dx] = 1;
      }
    }
    return { sprite, mask, center };
  }
  const apart = (a, b) => Math.abs(Math.atan2(Math.sin(2 * (a - b)), Math.cos(2 * (a - b))) / 2) * 180 / Math.PI;

  // Far from the camera and off to one side, where the line of sight crosses the car at an angle.
  let flatWorst = 0;
  for (const degrees of [0, 25, 60, 90, 145, 165]) {
    const heading = degrees * Math.PI / 180;
    const { sprite, mask, center } = film(700, 95, heading);
    const box = fitCarBox(sprite, mask, projection, length);
    assert.ok(box?.usable, `heading ${degrees}`);
    assert.ok(apart(box.heading, heading) < 7, `heading ${degrees} read as ${box.heading * 180 / Math.PI}`);
    assert.ok(Math.hypot(box.x - center.x, box.y - center.y) < length * .2, `position at ${degrees}`);
    assert.ok(Math.abs(box.length - length) < length * .1, `length ${box.length} at ${degrees}`);
    // The box drawn over the car surrounds the car: its floor, then its roof above it.
    assert.equal(box.corners.length, 4);
    assert.equal(box.frame.length, 8);
    assert.deepEqual([...box.frame.slice(0, 4)], [...box.corners]);
    assert.ok(box.frame.slice(4).every((point, i) => point.y < box.frame[i].y));
    const drawn = box.frame.reduce((sum, point) => [sum[0] + point.x / 8, sum[1] + point.y / 8], [0, 0]);
    let seenX = 0, seenY = 0, seen = 0;
    for (let i = 0; i < mask.p.length; i++) if (mask.p[i]) { seen++; seenX += i % mask.w; seenY += Math.floor(i / mask.w); }
    assert.ok(Math.hypot(drawn[0] - (sprite.x - sprite.w / 2 + seenX / seen), drawn[1] - (sprite.y - sprite.h / 2 + seenY / seen)) < 4,
      `rectangle at ${degrees}`);
    const flat = fitGroundRectangle(sprite, mask, projection, {}, true);
    flatWorst = Math.max(flatWorst, apart(flat.heading, heading));
  }
  // The flat reading is what this replaces: it turns the car toward the line of sight.
  assert.ok(flatWorst > 20, `flat reading was off by at most ${flatWorst}`);

  // Seen end on from there the car is a round blob, and so is a car only half found: neither says which way it points.
  const endOn = film(700, 95, 110 * Math.PI / 180);
  assert.equal(fitCarBox(endOn.sprite, endOn.mask, projection, length), null);
  const half = film(700, 95, 0);
  const columns = [...half.mask.p.keys()].filter(i => half.mask.p[i]).map(i => i % half.mask.w);
  const cut = Math.min(...columns) + (Math.max(...columns) - Math.min(...columns)) * .45;
  half.mask.p.forEach((_, i) => { if (i % half.mask.w > cut) half.mask.p[i] = 0; });
  assert.equal(fitCarBox(half.sprite, half.mask, projection, length), null);
  assert.equal(fitCarBox(half.sprite, half.mask, projection, length, true).usable, false);

  // The size of the box comes from the car where it was chosen.
  const chosen = film(420, 250, .2);
  const measured = measureCarBox(chosen.sprite, chosen.mask, projection, {});
  assert.equal(measured.box, true);
  assert.ok(Math.abs(measured.length - length) < length * .1, `length ${measured.length}`);
  assert.ok(apart(measured.heading, .2) < 7);
  // A shape no box covers, like smoke blown two ways, says nothing about the heading.
  const cross = { w: 40, h: 40, p: Uint8Array.from({ length: 1600 }, (_, i) => Number(Math.abs(i % 40 - 20) < 3 || Math.abs((i / 40 | 0) - 20) < 3)) };
  assert.equal(fitCarBox({ x: 420, y: 250, w: 150, h: 150 }, cross, projection, length), null);
  // Without a camera position there is no box to lay over the car, and the flat reading stands.
  const plain = createGroundProjection(guide.corners, guide.ratio);
  assert.equal(plain.eye, null);
  assert.equal(fitCarBox(chosen.sprite, chosen.mask, plain, length), null);
  assert.equal(measureCarBox(chosen.sprite, chosen.mask, plain, {}).box, undefined);
});

test('the largest usable floor circle sets the tilt and stays outlined during manual adjustment', async () => {
  const { estimateGroundTilt, groundGuideForTilt, createGroundProjection } = runInContext(
    perspectiveSource + '\n({ estimateGroundTilt, groundGuideForTilt, createGroundProjection })', createContext({}));
  const W = 360, H = 215;
  const car = { x: 62, y: 81, w: 66, h: 56 };
  const scale = W / width;
  const frame = { W, H, p: new Uint8ClampedArray(W * H * 4), scale };
  function drawCircle(tilt, { x: cx, y: cy }, color, imageRadius = 26) {
    const guide = groundGuideForTilt(W, H, tilt);
    const map = createGroundProjection(guide.corners, guide.ratio);
    const center = map.toGround(cx, cy);
    const edge = map.toGround(cx + imageRadius, cy);
    const radius = Math.hypot(edge.x - center.x, edge.y - center.y);
    const point = {};
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const onFloor = map.toGround(x, y, point);
      const inside = onFloor && (point.x - center.x) ** 2 + (point.y - center.y) ** 2 <= radius ** 2;
      if (inside) frame.p.set(color, (y * W + x) * 4);
    }
  }
  frame.p.fill(110);
  drawCircle(0, { x: 240, y: 83 }, [232, 232, 232, 255]);
  assert.equal(estimateGroundTilt(frame, car).angle, 0);
  const app = createApp({ mockVideoSource: quietSource });
  // Only what is read for the tilt is counted.
  app.listenToMoving({ moves: async () => false });
  app.video.videoHeight = Math.round(H / scale);
  app.video.pixels = frame.p;
  const outlines = [];
  app.overlay.getContext().ellipse = function (...ellipse) {
    outlines.push({ color: this.strokeStyle, ellipse });
  };
  const file = app.element('file');
  file.files = [{ name: 'track.mp4', size: 20 }];
  await file.onchange({ target: file });
  const slider = app.element('groundAngle');
  // A video that was only opened is not read for its tilt: that waits for the car.
  assert.equal(app.element('groundAngleValue').textContent, '0°');
  assert.equal(app.reads(), 0);
  app.addCar(car, shape, heading, null, null, frame);
  assert.equal(Number(slider.value), 0);
  assert.equal(app.element('groundAngleValue').textContent, '0°（自動）');
  assert.equal(app.element('groundAnglePrompt').hidden, true);
  assert.equal(app.element('sourceSeek').hidden, false);

  frame.p.fill(110);
  drawCircle(25, { x: 150, y: 150 }, [232, 232, 232, 255], 10);
  assert.ok(Math.abs(estimateGroundTilt(frame, car).angle - 25) <= 5);
  drawCircle(55, { x: 244, y: 86 }, [48, 99, 28, 255]);
  const estimate = estimateGroundTilt(frame, car);
  assert.ok(Math.abs(estimate.angle - 55) <= 3);
  assert.ok(Math.abs(estimate.marker.x * scale - 244) < 2);
  await file.onchange({ target: file });
  assert.equal(Number(slider.value), 0);
  assert.equal(app.element('analyze').disabled, true);
  app.addCar(car, shape, heading, null, null, frame);
  assert.equal(Number(slider.value), estimate.angle - 10);
  assert.equal(app.element('groundAngleValue').textContent, `${estimate.angle - 10}°（自動）`);
  const outline = outlines.at(-1);
  assert.equal(outline.color, '#ffe691');
  assert.ok(Math.abs(outline.ellipse[0] * scale - 244) < 2);
  slider.value = '30';
  slider.oninput();
  app.addCar(car, shape, heading, null, null, frame);
  assert.equal(slider.value, '30');
  assert.equal(app.element('groundAngleValue').textContent, '30°');
  assert.deepEqual(outlines.at(-1), outline);

  frame.p.fill(110);
  drawCircle(50, { x: 80, y: 85 }, [48, 99, 28, 255]);
  assert.equal(estimateGroundTilt(frame, { x: 85, y: 105, w: 112, h: 95 }), null);
  frame.p.fill(110);
  assert.equal(estimateGroundTilt(frame, car), null);
});

test('a dashed outer line does not override the solid floor marker', () => {
  const { estimateGroundTilt, groundGuideForTilt, createGroundProjection } = runInContext(
    perspectiveSource + '\n({ estimateGroundTilt, groundGuideForTilt, createGroundProjection })', createContext({}));
  const W = 360, H = 203;
  const guide = groundGuideForTilt(W, H, 55);
  const map = createGroundProjection(guide.corners, guide.ratio);
  const center = map.toGround(175, 65);
  const edge = map.toGround(305, 65);
  const radius = edge.x - center.x;
  const frame = { W, H, p: new Uint8ClampedArray(W * H * 4), scale: 1 };
  const point = {};
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const floor = map.toGround(x, y, point);
    let color = [74, 78, 77, 255];
    if (floor) {
      const dx = point.x - center.x, dy = point.y - center.y;
      const distance = Math.hypot(dx, dy);
      const sector = Math.floor((Math.atan2(dy, dx) + Math.PI) * 8);
      if (distance < radius * .13) color = [49, 102, 30, 255];
      else if (Math.abs(distance - radius) < 3 && sector % 5) color = [229, 226, 221, 255];
    }
    frame.p.set(color, (y * W + x) * 4);
  }
  const estimate = estimateGroundTilt(frame);
  assert.ok(Math.abs(estimate.angle - 55) <= 4);
  assert.ok(Math.abs(estimate.marker.x - 175) < 2);
  assert.ok(Math.abs(estimate.marker.y - 65) < 2);
  assert.ok(estimate.marker.radiusX < 25);
});

test('loading a video retries at higher resolution for a distant turf circle with a kerb', async () => {
  const W = 452, H = 255;
  const estimate = runInContext(perspectiveSource + '\nestimateGroundTilt', createContext({}));
  const pixelsForSize = (w, h, kerb = true) => {
    const pixels = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = x * W / w - 167, dy = y * H / h - 22;
      let color = [92, 91, 89, 255];
      if (kerb && (dx / 9) ** 2 + (dy / 3.6) ** 2 <= 1) {
        color = Math.cos(Math.atan2(dy / 3.6, dx / 9) * 3) > 0 ? [210, 65, 45, 255] : [225, 224, 216, 255];
      }
      if ((dx / 5.7) ** 2 + (dy / 1.65) ** 2 <= 1) color = [54, 105, 34, 255];
      pixels.set(color, (y * w + x) * 4);
    }
    return pixels;
  };
  assert.equal(estimate({ W, H, scale: 1, p: pixelsForSize(W, H, false) }, undefined, true), null);
  const app = createApp({ mockVideoSource: quietSource });
  // Only what is read for the tilt is counted.
  app.listenToMoving({ moves: async () => false });
  Object.assign(app.video, { videoWidth: W, videoHeight: H, pixelsForSize });
  const file = app.element('file');
  file.files = [{ name: 'distant-marker.mp4', size: 20 }];
  await file.onchange({ target: file });
  assert.equal(app.reads(), 0);
  app.addCar({ x: 300, y: 150, w: 66, h: 56 }, shape, heading, null);
  assert.equal(app.reads(), 2);
  const angle = Number(app.element('groundAngle').value);
  const rawAngle = estimate({ W, H, scale: 1, p: pixelsForSize(W, H) }, undefined, true).angle;
  assert.equal(angle, rawAngle - 10);
  assert.match(app.element('groundAngleValue').textContent, /（自動）/);
});

test('tile seams set an initial tilt when no floor circle is visible', async () => {
  const W = 360, H = 203;
  const { estimateGroundTilt, estimateTileTilt } = runInContext(
    perspectiveSource + '\n({ estimateGroundTilt, estimateTileTilt })', createContext({}));
  function tiles(w, h, withCrossSeam = true) {
    const p = new Uint8ClampedArray(w * h * 4);
    const convergence = Math.sin(55 * Math.PI / 180) / (W * .9);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x * W / w - W / 2, py = y * H / h - H / 2;
      const separation = 86 * (1 + convergence * py);
      const seam = Math.abs(Math.abs(px) - separation) < 1 || withCrossSeam && Math.abs(py + .025 * px) < 1;
      const covered = Math.abs(py) < 12 && Math.abs(px + 86) < 8;
      const gray = covered ? 55 : seam ? 116 : 158 + Math.round(py * .1);
      p.set([gray, gray, gray, 255], (y * w + x) * 4);
    }
    return p;
  }
  const frame = { W, H, scale: 1, p: tiles(W, H) };
  assert.equal(estimateGroundTilt(frame), null);
  assert.equal(estimateTileTilt({ ...frame, p: tiles(W, H, false) }), null);
  const { angle, marker } = estimateTileTilt(frame);
  assert.ok(Math.abs(angle - 55) <= 2, String(angle));
  assert.equal(marker.segments.length, 3);

  const app = createApp({ mockVideoSource: quietSource });
  // Only what is read for the tilt is counted.
  app.listenToMoving({ moves: async () => false });
  Object.assign(app.video, { videoWidth: W, videoHeight: H, pixelsForSize: tiles });
  const strokes = [];
  const ctx = app.overlay.getContext();
  ctx.moveTo = function (x, y) { strokes.push([x, y, this.strokeStyle]); };
  const file = app.element('file');
  file.files = [{ name: 'tiled-floor.mp4', size: 20 }];
  await file.onchange({ target: file });
  assert.equal(app.reads(), 0);
  const car = { x: 135, y: 115, w: 66, h: 56 };
  app.addCar(car, shape, heading, null);
  assert.equal(app.reads(), 2);
  const slider = app.element('groundAngle');
  // The seams are lines of the floor, which are read before the tiles are: they lie square on the floor that the tilt
  // guide itself draws at the angle whose tangent is the sine of the 55 degrees these were drawn with.
  assert.ok(Math.abs(Number(slider.value) - 39) <= 3, slider.value);
  assert.match(app.element('groundAngleValue').textContent, new RegExp(`^${slider.value}°( [左右]\\d+°)?（自動）$`));
  assert.equal(strokes.filter(([, , color]) => color === '#ffe691').length >= 4, true);
  const prompt = app.element('groundAnglePrompt');
  const previewControls = app.element('sourceSeek');
  assert.equal(prompt.hidden, true);
  // A tilt that was found puts the slider and the pad away, behind the button that asks for them.
  const pad = app.element('groundPad'), byHand = app.element('groundAngleManual');
  assert.deepEqual([slider.hidden, pad.hidden, byHand.hidden], [true, true, false]);
  byHand.onclick();
  assert.deepEqual([slider.hidden, pad.hidden, byHand.hidden], [false, false, true]);
  assert.equal(previewControls.hidden, false);
  slider.value = '35';
  slider.oninput();
  // The slider changes how steep the floor is, and keeps the way that the seams said it falls.
  assert.match(app.element('groundAngleValue').textContent, /^35°( [左右]\d+°)?$/);

  app.video.pixelsForSize = (w, h) => tiles(w, h, false);
  await file.onchange({ target: file });
  assert.equal(app.element('groundAngleValue').textContent, '0°');
  assert.equal(prompt.hidden, true);
  assert.equal(previewControls.hidden, false);
  assert.equal(slider.disabled, false);
  // Opening another video puts them away again, and a tilt that could not be found brings them out.
  assert.deepEqual([slider.hidden, pad.hidden], [true, true]);
  app.addCar(car, shape, heading, null);
  assert.deepEqual([slider.hidden, pad.hidden, byHand.hidden], [false, false, true]);
  assert.equal(prompt.hidden, false);
  assert.equal(slider.disabled, false);
  assert.equal(app.element('analyze').disabled, false);
  slider.value = '24';
  slider.oninput();
  assert.equal(prompt.hidden, true);
});

test('the visible tilt slider enables correction and zero restores the original analysis', () => {
  const app = createApp({ autoZoom: false });
  app.addCar({ x: 62, y: 81, w: 66, h: 56 }, shape, heading, null);
  const segments = [];
  const ctx = app.overlay.getContext();
  ctx.moveTo = ctx.lineTo = (x, y) => segments.push({ x, y });
  const slider = app.element('groundAngle');
  assert.equal(slider.disabled, false);
  assert.equal(slider.value, '0');
  slider.value = '30';
  slider.oninput();
  assert.ok(segments.at(-2).x - segments.at(-1).x > segments.at(-3).x - segments.at(-4).x);
  assert.equal(app.element('groundAngleValue').textContent, '30°');
  assert.equal(app.element('analyze').disabled, false);

  function analyze() {
    const track = app.begin({ W: width, H: height, p: background, scale: 1 });
    for (let i = 0; i < 20; i++) track(i / 30, scene(i));
    return app.track().samples.at(-1);
  }
  assert.equal(analyze().detectedRectangle.corners.length, 4);
  slider.value = '0';
  slider.oninput();
  assert.equal(analyze().detectedRectangle.corners, undefined);
  assert.equal(app.element('groundAngleValue').textContent, '0°');
});

test('the floor can be tilted any way, and the pad reads a drag as a tilt', () => {
  const { groundGuideForTilt, createGroundProjection, tiltFromPad, padFromTilt, tiltDirectionText } = runInContext(
    i18nSource + perspectiveSource + tiltPadSource + '\n({ groundGuideForTilt, createGroundProjection, tiltFromPad, padFromTilt, tiltDirectionText })',
    createContext({ document: { documentElement: { lang: 'ja' }, addEventListener() {}, querySelectorAll: () => [] }, window: { location: { search: '' } } }));
  const W = 640, H = 360;
  const edge = (corners, from, to) => Math.hypot(corners[to].x - corners[from].x, corners[to].y - corners[from].y);
  // Straight away, the far edge at the top is the short one, as it was before the floor could be turned.
  const away = groundGuideForTilt(W, H, 40).corners;
  assert.ok(edge(away, 0, 1) < edge(away, 3, 2));
  assert.equal(away[0].y, away[1].y);
  // Falling away to the right, to the left and toward the viewer, the short edge is on that side.
  const right = groundGuideForTilt(W, H, 40, 90).corners, left = groundGuideForTilt(W, H, 40, -90).corners;
  assert.ok(edge(right, 1, 2) < edge(right, 0, 3));
  assert.ok(edge(left, 0, 3) < edge(left, 1, 2));
  const toward = groundGuideForTilt(W, H, 40, 180).corners;
  assert.ok(edge(toward, 3, 2) < edge(toward, 0, 1));
  // Turned right around is the same floor upside down.
  for (const [i, corner] of toward.entries()) {
    assert.ok(Math.hypot(corner.x - (W - away[(i + 2) % 4].x), corner.y - (H - away[(i + 2) % 4].y)) < 1e-9);
  }
  // Whichever way, the middle of the picture stays the middle of the floor, and the floor maps back onto the picture.
  for (const direction of [0, 45, 90, 135, 180, -90, -30]) {
    const guide = groundGuideForTilt(W, H, 40, direction);
    const floor = createGroundProjection(guide.corners, guide.ratio, guide.eye);
    assert.ok(floor, `direction ${direction}`);
    const centre = floor.toGround(W / 2, H / 2);
    const first = floor.toGround(guide.corners[0].x, guide.corners[0].y), opposite = floor.toGround(guide.corners[2].x, guide.corners[2].y);
    assert.ok(Math.hypot(centre.x - (first.x + opposite.x) / 2, centre.y - (first.y + opposite.y) / 2) < 1e-6);
    const seen = floor.toGround(W * .6, H * .4), back = floor.toImage(seen.x, seen.y);
    assert.ok(Math.hypot(back.x - W * .6, back.y - H * .4) < 1e-6);
    // The camera stands on the side the floor comes closest, never under it.
    assert.ok(floor.eye.height > 0);
  }
  const eyeAway = groundGuideForTilt(W, H, 40).eye, eyeRight = groundGuideForTilt(W, H, 40, 90).eye;
  assert.ok(eyeAway.along > .5 && Math.abs(eyeAway.across - .5) < 1e-9);
  assert.ok(eyeRight.across < .5 && Math.abs(eyeRight.along - .5) < 1e-9);

  assert.deepEqual({ ...tiltFromPad(0, 0) }, { degrees: 0, direction: 0 });
  assert.deepEqual({ ...tiltFromPad(.02, -.02) }, { degrees: 0, direction: 0 });
  assert.deepEqual({ ...tiltFromPad(0, -1) }, { degrees: 75, direction: 0 });
  assert.deepEqual({ ...tiltFromPad(.4, 0) }, { degrees: 30, direction: 90 });
  assert.deepEqual({ ...tiltFromPad(-.4, 0) }, { degrees: 30, direction: -90 });
  assert.deepEqual({ ...tiltFromPad(0, .4) }, { degrees: 30, direction: 180 });
  assert.deepEqual({ ...tiltFromPad(-.001, .4) }, { degrees: 30, direction: 180 });
  assert.deepEqual({ ...tiltFromPad(.4, -.4) }, { degrees: 42, direction: 45 });
  // A thumb that is nearly straight is taken as straight, and one past the rim as on it.
  assert.equal(tiltFromPad(.03, -.8).direction, 0);
  // A little to one side is kept, since a slight turn is what a floor mostly needs.
  assert.equal(tiltFromPad(.07, -.8).direction, 5);
  assert.equal(tiltFromPad(.3, -.8).direction, 21);
  assert.deepEqual({ ...tiltFromPad(3, 0) }, { degrees: 75, direction: 90 });
  for (const [degrees, direction] of [[30, 45], [60, -120], [12, 180]]) {
    assert.deepEqual({ ...tiltFromPad(...padFromTilt(degrees, direction)) }, { degrees, direction });
  }
  assert.deepEqual([0, 45, 90, 180, -90, -45, 12, -170].map(tiltDirectionText), ['↑', '↗', '→', '↓', '←', '↖', '右12°', '左170°']);
});

test('pushing the dot across the pad tilts the floor that way, and the slider keeps the way it was turned', () => {
  const app = createApp({ autoZoom: false });
  const pad = app.element('groundPad'), slider = app.element('groundAngle'), shown = app.element('groundAngleValue');
  const middle = [width / 2, height / 2], radius = width / 2 * .8;
  // The finger goes two and a half times as far as the dot, from wherever it comes down.
  const at = (x, y) => ({ pointerId: 1, button: 0, clientX: middle[0] + x * radius, clientY: middle[1] + y * radius });
  const push = (x, y, from = [.3, -.2]) => {
    pad.onpointerdown(at(...from));
    pad.onpointermove(at(from[0] + x / .4, from[1] + y / .4));
  };
  // Nothing to correct before a car is chosen.
  push(.4, 0);
  pad.onpointerup({ pointerId: 1 });
  assert.equal(slider.value, '0');
  app.addCar({ x: 62, y: 81, w: 66, h: 56 }, shape, heading, null);
  const segments = [];
  const ctx = app.overlay.getContext();
  ctx.moveTo = ctx.lineTo = (x, y) => segments.push({ x, y });
  // Touching the pad moves nothing: the dot does not jump under the finger.
  pad.onpointerdown(at(.9, .1));
  pad.onpointerup({ pointerId: 1 });
  assert.equal(slider.value, '0');
  push(.4, 0);
  assert.equal(slider.value, '30');
  assert.equal(shown.textContent, '30° →');
  assert.deepEqual({ ...app.groundTilt() }, { key: '30@90', direction: 90 });
  // The green frame is drawn with its short side to the right.
  const [a, b, c, d] = segments.slice(-4);
  assert.ok(Math.hypot(c.x - b.x, c.y - b.y) < Math.hypot(d.x - a.x, d.y - a.y));
  pad.onpointermove(at(.3 + (.4 - .4) / .4, -.2 - .8 / .4));
  assert.equal(shown.textContent, '60°');
  assert.deepEqual({ ...app.groundTilt() }, { key: 60, direction: 0 });
  pad.onpointerup({ pointerId: 1 });
  pad.onpointermove({ pointerId: 1, clientX: middle[0] + radius, clientY: middle[1] });
  assert.equal(shown.textContent, '60°');

  // The next push starts from where the dot was left, and it stops at the rim.
  push(-.4, 1.2, [-.5, .5]);
  assert.equal(shown.textContent, '42° ↙');
  pad.onpointerup({ pointerId: 1 });
  push(-2, 2);
  assert.equal(shown.textContent, '75° ↙');
  pad.onpointerup({ pointerId: 1 });
  push(.4 / Math.SQRT2 * (75 - 42) / 30, -.4 / Math.SQRT2 * (75 - 42) / 30);
  pad.onpointerup({ pointerId: 1 });
  assert.equal(shown.textContent, '42° ↙');
  slider.value = '20';
  slider.oninput();
  assert.equal(shown.textContent, '20° ↙');
  assert.equal(app.groundTilt().key, '20@-135');
  // Without a tilt there is no way for it to go.
  slider.value = '0';
  slider.oninput();
  slider.value = '20';
  slider.oninput();
  assert.equal(shown.textContent, '20°');
  // Each arrow key moves the dot five degrees.
  let kept = 0;
  pad.onkeydown({ key: 'ArrowRight', preventDefault() { kept++; } });
  pad.onkeydown({ key: 'Tab', preventDefault() { kept++; } });
  assert.equal(kept, 1);
  assert.equal(slider.value, '21');
  assert.equal(app.groundTilt().direction, 14);
  assert.equal(shown.textContent, '21° 右14°');
});

test('the selected car rectangle previews tilt changes without rereading video pixels', () => {
  const app = createApp();
  const w = 72, h = 58, heading = .5;
  const mask = { w, h, p: new Uint8Array(w * h), count: 0, sumX: 0, sumY: 0, xx: 0, xy: 0, yy: 0 };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - w / 2, dy = y - h / 2;
      if (Math.abs(dx * Math.cos(heading) + dy * Math.sin(heading)) > 28 ||
          Math.abs(dy * Math.cos(heading) - dx * Math.sin(heading)) > 11) continue;
      mask.p[y * w + x] = 1;
      mask.count++;
      mask.sumX += x;
      mask.sumY += y;
      mask.xx += x * x;
      mask.xy += x * y;
      mask.yy += y * y;
    }
  }
  Object.assign(app.overlay, { width, height });
  const ctx = app.overlay.getContext();
  const rectangles = [];
  let path;
  ctx.beginPath = () => { path = []; };
  ctx.moveTo = ctx.lineTo = (x, y) => path.push([x, y]);
  ctx.stroke = function () {
    if (this.strokeStyle === '#42dfaa') rectangles.push(path);
  };
  app.addCar({ x: 195, y: 115, w, h }, shape, heading, { x: 231, y: 144, w, h, canvas: { width: w, height: h } }, mask);
  // Choosing the car looks at the floor for its tilt. The slider after it reads nothing.
  const read = app.reads();
  const original = rectangles.at(-1);
  assert.equal(original.length, 4);
  const slider = app.element('groundAngle');
  slider.value = '45';
  slider.oninput();
  // With a floor to stand on, the car is outlined as a box: its floor, its roof, and the four edges between them.
  const corrected = rectangles.at(-1);
  assert.equal(corrected.length, 16);
  assert.notDeepEqual(corrected.slice(0, 4), original);
  slider.value = '0';
  slider.oninput();
  assert.deepEqual(rectangles.at(-1), original);
  assert.equal(app.reads(), read);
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
  const [x, y] = carPosition(0);
  const frame = { W: width, H: height, scale: 1, p: scene(0).pixels };
  const axis = estimateBodyAxis(frame, { x, y }, { w: 62, h: 50 });
  assert.ok(Math.abs(axis - heading) < .08);
  assert.equal(estimateBodyAxis({ ...frame, p: background }, { x, y }, { w: 22, h: 50 }), Math.PI / 2);
});

test('one car stays tracked and emits smoke with one analysis read per input frame', () => {
  const app = createApp({ autoZoom: false });
  const trackFrame = start(app);
  const track = app.track();
  const read = app.reads();
  let smoking = false;
  for (let frame = 0; frame < 98; frame++) {
    const t = frame / 30;
    trackFrame(t, scene(frame));
    smoking ||= track.smoke.puffs.some(puff => t - puff.t < .2);
  }
  assert.equal(app.reads() - read, 98);
  assert.ok(smoking);
  assert.equal(track.samples.length, 97);
  assert.ok(track.samples.every(sample => Math.abs(sample.x - carPosition(sample.t * 30)[0]) < 12));
  assert.ok(track.samples.filter(sample => Number.isFinite(sample.drift)).length > 85);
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

test('auto zoom begins at full frame and pans at 1.2x between close shots', () => {
  const app = createApp();
  start(app);
  const track = app.track();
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
  const app = createApp();
  app.video.duration = 2.5;
  start(app);
  const track = app.track();
  for (let frame = 0; frame < 2.5 * 30; frame++) {
    const t = frame / 30;
    app.observe(track, driftSample(track, t, 48));
    app.updateCameraWork(t);
    const crop = app.zoomCropAt(t);
    assert.ok(!crop || crop.zoom === 1.2);
    if (t >= 2) assert.equal(crop, null);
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
  const app = createApp();
  app.video.duration = 29;
  start(app);
  const track = app.track();
  for (let frame = 155; frame <= 174; frame++) {
    const t = frame / 30;
    app.observe(track, { ...driftSample(track, t, 0), x: 110, speed: 0, trackingValid: false });
    app.updateCameraWork(t);
    if (frame < 174) assert.equal(app.zoomCropAt(t), null);
  }
  assert.equal(track.motion.driveStartedAt, null);
  assert.equal(app.zoomCropAt(174 / 30)?.zoom, 1.2);
  for (let frame = 175; frame <= 780; frame++) {
    const t = frame / 30;
    app.observe(track, { ...driftSample(track, t, 0), x: 110, speed: 0, trackingValid: false });
    app.updateCameraWork(t);
  }
  assert.equal(app.zoomCropAt(26)?.zoom, 1.2);
  app.updateCameraWork(27);
  assert.equal(app.zoomCropAt(27), null);
});

test('opening ends at 20 percent even if there is no recent rectangle fit', () => {
  for (const hasTrack of [false, true]) {
    const app = createApp();
    app.video.duration = 38.7;
    start(app);
    const track = app.track();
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

test('a tracking gap and an unconfirmed sign flip do not trigger another close cut', () => {
  const app = createApp();
  app.video.videoWidth = 2000;
  start(app);
  const track = app.track();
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

test('a steady circular drift can get one additional close shot after seven seconds of follow', () => {
  for (const { duration, gap } of [
    { duration: 22.7, gap: false },
    { duration: 22.7, gap: true },
    { duration: 45, gap: false },
  ]) {
    const app = createApp();
    app.video.duration = duration;
    start(app);
    const track = app.track();
    const cuts = new Set();
    for (let frame = 0; frame < duration * 30; frame++) {
      const t = frame / 30;
      const tracked = !(gap && t >= 8 && t < 9);
      app.observe(track, {
        ...driftSample(track, t, 39),
        x: 320 + Math.cos(t * 1.8) * 64,
        y: 120 + Math.sin(t * 1.8) * 64,
        trackingValid: tracked,
        zoomValid: tracked,
      });
      app.updateCameraWork(t);
      const crop = app.zoomCropAt(t);
      if (crop?.zoom >= 1.5) cuts.add(track.director.lastZoomAt);
      if (t >= duration - 2) assert.equal(crop, null);
    }
    assert.equal(cuts.size, 2);
    const [first, second] = cuts;
    const earliest = Math.max(first + 2, gap ? 9 : 0) + 7;
    assert.ok(second >= earliest && second < earliest + .15);
    assert.ok(second + 2 <= duration - 2);
  }
});

test('a sustained straight or a confirmed switchback opens another close cut', () => {
  for (const isSwitchback of [false, true]) {
    const app = createApp();
    app.video.videoWidth = 2000;
    start(app);
    const track = app.track();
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

test('rally dust leaves pale haze after the dense clouds fade in recorded frames', () => {
  const app = createApp({ autoZoom: false });
  start(app);
  const track = app.track();
  track.smoke.puffs.push({
    kind: 'white', t: 0, life: 2, alpha: .7, size: 24, growth: 15, x: 100, y: 100, vx: 0, vy: 0, texture: 0,
  });
  const renderer = app.createDriveFrameRenderer();
  const textures = [];
  const positions = [];
  const source = {};
  const ctx = {
    canvas: { width, height },
    save() {}, restore() {}, measureText: () => ({ width: 20 }), fillRect() {}, fillText() {},
    drawImage(image, x, y, w, h) {
      if (image === source) return;
      textures.push(image);
      positions.push({ x: x + w / 2, y: y + h / 2, w });
    },
  };
  const paint = time => renderer.paintRecording(ctx, renderer.prepare(time), { source });
  paint(.25);
  paint(.5);
  assert.equal(textures[0], textures[1]);
  // Compare the red and blue light in a cloud to tell neutral smoke from warm dust and paler haze.
  const warmth = ({ pixels }) => {
    let red = 0, blue = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      red += pixels[i] * pixels[i + 3];
      blue += pixels[i + 2] * pixels[i + 3];
    }
    return red / blue;
  };
  const isDust = texture => warmth(texture) > 1.25;
  const isHaze = texture => warmth(texture) > 1.08 && !isDust(texture);
  assert.ok(Math.abs(warmth(textures[0]) - 1) < .04);
  const { pixels, width: size } = textures[0];
  const row = y => Array.from({ length: size }, (_, x) => (y * size + x) * 4);
  for (const i of [...row(0), ...row(size - 1)]) assert.equal(pixels[i + 3], 0);
  const brightness = y => {
    const lit = row(y).filter(i => pixels[i + 3] > 60);
    return lit.reduce((sum, i) => sum + pixels[i], 0) / lit.length;
  };
  assert.ok(brightness(Math.round(size * .3)) > brightness(Math.round(size * .7)), 'the underside is in shade');

  app.element('smokeColor').value = 'dust';
  for (let frame = 0; frame <= 45; frame++) {
    app.observe(track, driftSample(track, frame / 30, 48));
  }
  const nearClouds = track.smoke.puffs.filter(puff => puff.kind === 'dust');
  const hazeClouds = track.smoke.puffs.filter(puff => puff.kind === 'haze');
  assert.ok(nearClouds.length > hazeClouds.length && hazeClouds.length > 0);
  assert.ok(nearClouds.every(puff => puff.life < 1 && puff.vx < 0));
  assert.ok(hazeClouds.every(puff => puff.life >= 2.75 && puff.alpha < nearClouds.at(-1).alpha));
  paint(1.5);
  assert.ok(textures.some(isDust));

  textures.length = 0;
  paint(3.6);
  assert.ok(textures.length > 0);
  assert.ok(textures.every(isHaze));
  textures.length = 0;
  paint(4.8);
  assert.equal(textures.length, 0);

  const haze = hazeClouds.at(-1);
  track.smoke.puffs = [haze];
  paint(haze.t + .2);
  const first = positions.at(-1);
  paint(haze.t + .8);
  const later = positions.at(-1);
  assert.ok(later.w > first.w);
  assert.ok(later.x > first.x);
  assert.ok(later.y - haze.vy * .8 < first.y - haze.vy * .2);
});

test('white smoke has an extra amount level that survives restoring a saved edit', () => {
  const app = createApp();
  const color = app.element('smokeColor');
  const amount = app.element('smokeAmount');
  amount.value = '5';
  amount.oninput();
  const previousMax = app.smokeVolume();
  amount.value = '6';
  amount.oninput();
  assert.equal(app.smokeVolume(), previousMax * 1.5);
  const whiteEdit = app.readEditEffects();

  color.value = 'dust';
  color.onchange();
  assert.equal(Number(amount.max), 5);
  assert.equal(amount.value, '5');
  assert.equal(app.smokeVolume(), previousMax);

  app.applyEditEffects(whiteEdit);
  assert.equal(Number(amount.max), 6);
  assert.equal(amount.value, '6');
  assert.equal(app.smokeVolume(), previousMax * 1.5);
});

test('rally dust grows with straight-line speed and becomes denser during a slide', () => {
  const { DriftSmoke } = createApp();
  const length = 48;
  function drive(speed, angle, dust) {
    const smoke = new DriftSmoke();
    const samples = [];
    for (let frame = 0; frame <= 30; frame++) {
      const t = frame / 30;
      samples.push({ t, x: t * speed, y: 120, vx: speed, vy: 0, speed, pathDistance: t * speed });
      smoke.update(samples, angle, length, true, true, 1, 14, dust);
    }
    samples.push({ ...samples.at(-1), t: 31 / 30, vx: 0, speed: 0 });
    smoke.update(samples, angle, length, true, true, 1, 14, dust);
    assert.ok(smoke.puffs.every(puff => puff.t <= 1));
    return smoke;
  }
  const slow = drive(50, 0, true);
  const straight = drive(150, 0, true);
  const sliding = drive(150, 48, true);
  assert.equal(drive(150, 0, false).puffs.length, 0);
  assert.ok(straight.puffs.some(puff => puff.kind === 'dust'));
  assert.ok(straight.puffs.some(puff => puff.kind === 'haze'));
  assert.ok(straight.density > slow.density && sliding.density > straight.density);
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
  start(app);
  const track = app.track();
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
  app.observe(track, { ...driftSample(track, 10.05, 0), x: 210 });
  const follow = renderer.prepare(10.05);
  assert.ok(follow.previewDue && follow.zoomChanged);
  assert.equal(follow.crop.zoom, 1.2);
});

test('drift angles reject isolated spikes and follow a sustained direction change', () => {
  const createFilter = runInContext(trackingSource + '\ncreateDriftAngleFilter', createContext({}));
  const filter = createFilter();
  const at = (frame, angle) => filter(frame / 30, angle);
  assert.equal(at(0, 25).angle, 25);
  assert.equal(at(1, -150).angle, 25);
  assert.equal(at(2, null).held, true);
  const recovered = at(3, 33);
  assert.ok(recovered.angle > 25 && recovered.angle < 33);
  assert.equal(at(4, -32).angle, recovered.angle);
  assert.equal(at(5, -38).held, true);
  const switched = at(6, -42);
  assert.equal(switched.held, false);
  assert.ok(switched.angle < 0 && switched.angle > -42);
  assert.ok(at(7, -43).angle < switched.angle);
  assert.equal(at(11, null).angle, null);
  assert.equal(at(12, 178).angle, 178);
  const acrossWrap = at(13, -177);
  assert.equal(acrossWrap.held, false);
  assert.ok(Math.abs(acrossWrap.angle) > 175);
});

function driftObservation(time, raw, { stopped = false } = {}) {
  const axis = raw === null ? null : ((raw + 270) % 180) - 90;
  return { x: time * 150, y: 100, length: 42, axis, travel: stopped ? null : 0, raw, stopped };
}

test('completed drift analysis fixes a front reversal and bridges only short, supported gaps', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftFrames', createContext({}));
  const frames = [
    { t: 0, observation: driftObservation(0, 32) },
    { t: .04, observation: driftObservation(.04, -145) },
    { t: .08, observation: driftObservation(.08, null) },
    { t: .12, observation: driftObservation(.12, 39) },
    { t: .16, observation: driftObservation(.16, null, { stopped: true }) },
    { t: .20, observation: null },
    { t: .24, observation: driftObservation(.24, -32) },
    { t: .34, observation: null },
    { t: .60, observation: driftObservation(.60, -36) },
  ];
  const values = analyze(frames);
  assert.equal(values[1].raw, -145);
  assert.equal(values[1].angle, 35);
  assert.equal(values[1].inferred, false);
  assert.equal(values[2].angle, 37.25);
  assert.equal(values[2].inferred, true);
  assert.equal(values[4].angle, null);
  assert.equal(values[5].angle, null);
  assert.equal(values[7].angle, null);
});

test('completed drift analysis keeps a real switch and handles angle wraparound', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftFrames', createContext({}));
  const directionChanges = [42, 35, 21, 3, -17, -30, -43];
  const wraparound = [158, 173, 179, -175, -163];
  for (const angles of [directionChanges, wraparound]) {
    const frames = angles.map((raw, index) => ({ t: index * .04, observation: driftObservation(index * .04, raw) }));
    for (const [index, sample] of analyze(frames).entries()) {
      assert.ok(Math.abs(sample.angle - angles[index]) <= 6);
      assert.equal(Math.sign(sample.angle), Math.sign(angles[index]));
      assert.equal(sample.inferred, false);
    }
  }
  const briefSpike = [30, 32, 81, 36, 39].map((raw, index) => ({
    t: index * .04, observation: driftObservation(index * .04, raw),
  }));
  const repaired = analyze(briefSpike)[2];
  assert.equal(repaired.raw, 81);
  assert.equal(repaired.angle, 33.75);
  assert.equal(repaired.inferred, true);
});

test('drift analysis removes a brief run of spikes and reduces smaller isolated jitter', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftFrames', createContext({}));
  const values = [30, 32, 81, 78, 38, 40, 41, 53, 42, 41].map((raw, index) => ({
    t: index * .04, observation: driftObservation(index * .04, raw),
  }));
  const result = analyze(values);
  assert.deepEqual(Array.from(result.slice(2, 4), point => [point.raw, point.angle, point.inferred]),
    [[81, 34, true], [78, 36, true]]);
  assert.ok(result[7].angle >= 46 && result[7].angle < 51);
  assert.equal(result[7].inferred, false);
});

test('a longer gap is filled only when position observations show continuous motion', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftFrames', createContext({}));
  const frames = Array.from({ length: 11 }, (_, index) => {
    const t = index * .05;
    return { t, observation: driftObservation(t, index === 0 ? 34 : index === 10 ? 44 : null) };
  });
  const midpoint = analyze(frames)[5];
  assert.equal(midpoint.angle, 39);
  assert.equal(midpoint.inferred, true);
  const lostCar = frames.map((frame, index) => index < 3 || index > 7 ? frame : { ...frame, observation: null });
  assert.equal(analyze(lostCar)[5].angle, null);
});

test('a continuously tracked gap follows the slopes on both sides without a travel spike', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftFrames', createContext({}));
  const frames = Array.from({ length: 19 }, (_, index) => {
    const t = index * .05;
    const angle = ({ 0: 24, 1: 25, 17: 57, 18: 58 })[index] ?? null;
    const observation = driftObservation(t, angle);
    if (index === 9) observation.travel = 86;
    return { t, observation };
  });
  const result = analyze(frames);
  const gap = result.slice(2, 17);
  assert.ok(gap.every(point => point.inferred));
  assert.ok(result[2].angle - result[1].angle < 1.5);
  assert.ok(result[17].angle - result[16].angle < 1.5);
  assert.ok(gap.every((point, i) => i === 0 || (point.angle >= gap[i - 1].angle && point.angle - gap[i - 1].angle < 4)));

  frames[7].observation.stopped = true;
  assert.equal(analyze(frames)[9].angle, null);
});

test('drift analysis replaces a detached run across missing frames and preserves a connected turn', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftFrames', createContext({}));
  const analyzeAngles = angles => analyze(angles.map((raw, index) => {
    const t = index * .04;
    return { t, observation: driftObservation(t, raw) };
  }));
  const detached = [25, 27, 29, null, 76, 79, 78, null, 82, null, 42, 44, 46];
  const repaired = analyzeAngles(detached);
  assert.deepEqual(Array.from(repaired, point => point.raw), detached);
  assert.ok(repaired.slice(3, 10).every(point => point.inferred));
  for (let i = 3; i <= 10; i++) {
    const step = repaired[i].angle - repaired[i - 1].angle;
    assert.ok(step > 0 && step < 3);
  }

  const turn = [25, 27, 29, 44, 62, 76, 79, 70, 55, 38, 23, 16];
  const connected = analyzeAngles(turn);
  assert.ok(connected.every(point => !point.inferred));
  assert.ok(connected[6].angle >= 70);
});

test('drift analysis uses supported gap edges and leaves an uncertain join empty', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftFrames', createContext({}));
  const run = angles => analyze(angles.map((angle, index) => {
    const t = index * .04;
    return { t, observation: driftObservation(t, angle) };
  }));
  const beforeGap = [24, 26, 72, null, null, 32, 34];
  for (const angles of [beforeGap, beforeGap.slice().reverse()]) {
    const result = run(angles);
    const spike = result.find(point => point.raw === 72);
    assert.ok(spike.inferred && spike.angle > 26 && spike.angle < 32);
    for (const point of result.filter(point => point.raw === null)) {
      assert.ok(point.inferred && point.angle > 26 && point.angle < 32);
    }
  }

  const uncertain = run([24, 26, 72, null, null, 98, 100]);
  assert.equal(uncertain[3].angle, null);
  assert.equal(uncertain[4].angle, null);

  const turn = run([43, 30, null, null, -21, -34]);
  assert.ok(turn[2].inferred && turn[2].angle > 0);
  assert.ok(turn[3].inferred && turn[3].angle < 0);
  const wrapped = run([162, 174, null, null, -172, -160]);
  assert.ok(wrapped.slice(2, 4).every(point => point.inferred && Math.abs(point.angle) > 175));
});

test('the robust drift curve reduces isolated outliers and follows the timing of figure-eight turns', () => {
  const fit = runInContext(trackingSource + driftAnalysisSource + '\nfitDriftCurve', createContext({}));
  const frames = Array.from({ length: 101 }, (_, i) => ({ t: i * .04 + (i % 2) * .004 }));
  const sample = (angle, inferred = false) => ({ raw: inferred ? null : angle, angle, inferred, travel: 0 });
  const circle = frames.map((_, i) => sample(i === 30 ? -65 : -28 + (i % 2 ? 4 : -4)));
  const circleFit = fit(frames, circle);
  assert.ok(Math.abs(circleFit[30].angle + 28) < 5);
  assert.equal(circleFit[30].previousAngle, -65);
  assert.ok(Math.abs(circleFit[51].angle - circleFit[50].angle) < 1);

  const expected = ({ t }) => 36 * Math.sin(2 * Math.PI * t);
  const turns = frames.map((frame, i) => sample(i >= 11 && i <= 14 ? 130 : expected(frame), i >= 11 && i <= 14));
  const turnFit = fit(frames, turns);
  assert.ok(Math.abs(turnFit[12].angle) < 10);
  assert.ok(turnFit[12].angle > 0 && turnFit[13].angle < 0);
  assert.ok(Math.min(...turnFit.map(point => point.angle)) < -32);
  assert.ok(Math.max(...turnFit.map(point => point.angle)) > 32);
});

test('the drift curve leaves unsupported gaps empty and unwraps angles when a spin crosses 180 degrees', () => {
  const fit = runInContext(trackingSource + driftAnalysisSource + '\nfitDriftCurve', createContext({}));
  const angles = [25, 28, 30, null, null, null, -38, -35, -32];
  const toSamples = values => values.map(angle => ({ raw: angle, angle, inferred: false, travel: 0 }));
  const toFrames = values => values.map((_, i) => ({ t: i * .04 }));
  const split = fit(toFrames(angles), toSamples(angles));
  assert.deepEqual(Array.from(split.slice(3, 6), point => point.angle), [null, null, null]);
  assert.ok(split[2].angle > 28 && split[6].angle < -36);

  const wrapped = [159, 167, 175, -177, -169, -161];
  const smooth = fit(toFrames(wrapped), toSamples(wrapped));
  assert.ok(smooth.every((point, i) => Math.abs(point.angle - wrapped[i]) < .01));
  const rotations = Array.from({ length: 115 }, (_, i) => ((157 - 8 * i) % 360 + 540) % 360 - 180);
  const rotating = fit(toFrames(rotations), toSamples(rotations));
  assert.ok(rotating.every((point, i) => Math.abs(point.angle - rotations[i]) < .01));
});

test('direction-first analysis separates trajectory and heading errors and preserves a real switch', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftDirections', createContext({}));
  const frames = Array.from({ length: 45 }, (_, i) => {
    const t = i * .04;
    const heading = Math.max(-37, Math.min(37, (20 - i) * 7));
    const observation = driftObservation(t, heading);
    if (i >= 7 && i <= 11) {
      observation.travel = 95;
      observation.raw = heading - 180;
      observation.aspectRatio = 1.2;
    }
    if (i === 29) Object.assign(observation, { stopped: true, travel: null, raw: null });
    return { t, observation };
  });
  const result = analyze(frames);
  assert.ok(result.slice(7, 12).every(point => Math.abs(point.travel) < 1 && point.heading > 29 && point.angle > 29));
  assert.equal(result[9].raw, -143);
  assert.ok(result[19].angle > 0 && result[21].angle < 0);
  assert.equal(result[29].angle, null);
  assert.equal(result[29].heading, null);
  assert.equal(result[29].travel, null);
});

test('the fitted floor trajectory stabilizes the travel tangent and respects stops', () => {
  const { trajectoryTravel, analysisTravel, driftAngleDelta } = runInContext(
    trackingSource + driftAnalysisSource + '\n({ trajectoryTravel, analysisTravel, driftAngleDelta })', createContext({}),
  );
  let seed = 371;
  function coordinateNoise() {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 2 ** 32 * 2 - 1;
  }
  const frames = Array.from({ length: 90 }, (_, i) => {
    const t = i / 30 + (i % 2) * .002;
    const phase = t * 1.5;
    return { t, truth: phase * 180 / Math.PI + 90, observation: {
      x: 30 * Math.cos(phase) + coordinateNoise(), y: 30 * Math.sin(phase) + coordinateNoise(),
      length: 35, travel: null, stopped: false,
    } };
  });
  let previousError = 0, fittedError = 0, samples = 0;
  for (let i = 5; i < frames.length - 5; i++) {
    const previous = analysisTravel(frames, i, true), fitted = trajectoryTravel(frames, i);
    if (!Number.isFinite(previous) || !Number.isFinite(fitted)) continue;
    const { truth } = frames[i];
    previousError += driftAngleDelta(previous, truth) ** 2;
    fittedError += driftAngleDelta(fitted, truth) ** 2;
    samples++;
  }
  assert.ok(samples > 70);
  assert.ok(fittedError < previousError * .5);
  frames[40].observation.stopped = true;
  assert.equal(trajectoryTravel(frames, 40), null);
  assert.equal(trajectoryTravel(frames, 41), undefined);

  const stationary = frames.map(frame => ({ ...frame, observation: { ...frame.observation, x: 100, y: 100, stopped: false } }));
  assert.equal(trajectoryTravel(stationary, 40), null);
});

test('consecutive forward readings prevent a supported car front from being reversed', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftDirections', createContext({}));
  const frames = Array.from({ length: 38 }, (_, i) => {
    const t = i / 30;
    const raw = i >= 24 && i <= 30 ? -39 : 141;
    return { t, observation: { ...driftObservation(t, raw), aspectRatio: 1.7 } };
  });
  const sample = analyze(frames)[27];
  assert.equal(sample.raw, -39);
  assert.ok(Math.abs(sample.previousAngle - 141) < 1);
  assert.ok(Math.abs(sample.travel) < 1);
  assert.ok(Math.abs(sample.heading + 39) < 1);
  assert.ok(Math.abs(sample.angle + 39) < 1);
});

test('consistent travel helps recover an isolated reversed-front segment without flipping backward motion', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftDirections', createContext({}));
  const frames = Array.from({ length: 18 }, (_, i) => {
    const t = i < 3 ? i / 30 : i < 15 ? .25 + (i - 3) / 30 : .25 + 11 / 30 + .22 + (i - 15) / 30;
    const raw = i < 3 || i >= 15 ? -34 : 146;
    return { t, observation: { ...driftObservation(t, raw), aspectRatio: 1.8 } };
  });
  const result = analyze(frames);
  assert.ok(result.slice(3, 15).every(point => point.raw === 146 && Math.abs(point.angle + 34) < 1));
  assert.ok(result.every(point => Math.abs(point.travel) < 1));

  const backwards = frames.map(({ t }) => ({ t, observation: driftObservation(t, 146) }));
  assert.ok(analyze(backwards).every(point => Math.abs(point.angle - 146) < 1));
});

test('a predicted front does not turn a rejected rectangular axis into a measured heading', () => {
  const { analyzeDriftDirections, createCarOrientation } = runInContext(
    trackingSource + driftAnalysisSource + '\n({ analyzeDriftDirections, createCarOrientation })', createContext({}),
  );
  const toRadians = degrees => degrees * Math.PI / 180;
  const orient = createCarOrientation(toRadians(20));
  const frames = Array.from({ length: 24 }, (_, i) => {
    const t = i / 30;
    const axis = i === 12 || i === 13 ? 102 : 20;
    const pose = orient({ heading: toRadians(axis) }, 0, t);
    return { t, observation: { ...driftObservation(t, pose.drift), axis, frontMeasured: pose.frontMeasured, aspectRatio: 1.8 } };
  });
  assert.ok(Math.abs(frames[12].observation.raw - 20) < .01);
  assert.equal(frames[12].observation.frontMeasured, false);
  const result = analyzeDriftDirections(frames);
  assert.ok(result.slice(12, 14).every(point => point.inferred && Math.abs(point.angle - 20) < 1));
  assert.equal(result[14].inferred, false);
});

test('ambiguous front observations only fill in between two supported directions', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftDirections', createContext({}));
  const angles = [-29, -31, -33, -35, 144, 142, -39, -41, -43, -45];
  const frames = angles.map((raw, i) => {
    const t = i / 30;
    return { t, observation: { ...driftObservation(t, raw), aspectRatio: i === 4 || i === 5 ? 1.20 : 1.7 } };
  });
  const result = analyze(frames);
  assert.equal(result[4].raw, 144);
  assert.ok(result.slice(4, 6).every(point => point.inferred && point.angle < -32 && point.angle > -42));
  const unconfirmed = analyze(frames.slice(0, 7));
  assert.deepEqual(Array.from(unconfirmed.slice(4, 6), point => point.angle), [null, null]);
  const compromised = frames.map((frame, i) => i < 6 ? frame : {
    ...frame, observation: { ...driftObservation(frame.t, angles[i] + 180), aspectRatio: 1.7 },
  });
  // With the same rectangular axis on both sides, reliable near-side data can resolve the front.
  const resultWithReverse = analyze(compromised);
  assert.ok(resultWithReverse.slice(4, 6).every(point => point.angle === null || Math.abs(point.angle) < 90));
});

test('stable travel bridges a weak front run without flattening a supported cutback', () => {
  const analyze = runInContext(trackingSource + driftAnalysisSource + '\nanalyzeDriftDirections', createContext({}));
  const frames = Array.from({ length: 30 }, (_, i) => {
    const t = i / 30;
    const weak = i >= 9 && i <= 17;
    const raw = weak ? 11 + 4 * (i - 9) : -34 + i * .4;
    return { t, observation: { ...driftObservation(t, raw), aspectRatio: weak ? (i === 13 ? 1.18 : 1.35) : 1.7 } };
  });
  const result = analyze(frames);
  assert.ok(result.slice(9, 18).every(point => point.inferred && Math.abs(point.travel) < 1 &&
    Math.abs(point.heading - (-34 + 13 * .4)) < 4));
  assert.equal(result[12].raw, 23);
  assert.ok(!result[8].inferred && !result[18].inferred);

  const interrupted = frames.map((frame, i) => i === 13 ? {
    ...frame, observation: { ...frame.observation, stopped: true },
  } : frame);
  const stopped = analyze(interrupted);
  assert.equal(stopped[13].angle, null);
  assert.ok(!stopped.slice(9, 18).some(point => point.inferred));

  const cutback = frames.map(({ t }, i) => ({
    t, observation: { ...driftObservation(t, Math.max(-35, Math.min(35, (i - 13) * 7))), aspectRatio: 1.7 },
  }));
  const changing = analyze(cutback);
  assert.ok(changing[10].angle < -15 && changing[16].angle > 15);
  assert.ok(changing.slice(9, 18).every(point => !point.inferred));
});

test('the preview is copied before recording-only titles and labels are painted', () => {
  const app = createApp();
  start(app);
  const renderer = app.createDriveFrameRenderer();
  const intro = { width, height };
  const source = {};
  const events = [];
  Object.assign(app.overlay, { width, height });
  const track = app.track();
  app.observe(track, {
    ...driftSample(track, 0, 20), heading: .4, travel: 0, frontValid: true, travelValid: true,
    detectedRectangle: { x: 200, y: 100, length: 40, breadth: 20, heading: 0 },
  });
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
  app.overlay.getContext().stroke = function () {
    if (this.strokeStyle !== '#fff') events.push(this.strokeStyle);
  };
  app.overlay.getContext().setLineDash = pattern => events.push(Array.from(pattern));
  renderer.paintRecording(ctx, renderer.prepare(0), { source, copyPreview: true, introElapsed: 0 });
  assert.deepEqual(events, ['source', 'preview', 'intro']);

  events.length = 0;
  renderer.paintRecording(ctx, renderer.prepare(3), { source, copyPreview: true, introElapsed: 1000 });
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

test('the end card reveals stamps in drive order and paints each stamp once', async () => {
  const stamped = [];
  const logos = [];
  const wordmark = { width: 860, height: 234 };
  let trailCanvas;
  const app = createApp({ onCanvasDraw(canvas, source) {
    if (!source?.stamp) return;
    stamped.push(source.stamp);
    trailCanvas = canvas;
  } });
  start(app);
  app.setCardWordmark(wordmark);
  const track = app.track();
  const sprite = stamp => ({ canvas: { stamp }, x: 200, y: 100, w: 40, h: 25 });
  for (let i = 0; i < 7; i++) {
    track.samples.push({ t: 4 + i * 7, sprite: i === 3 ? null : sprite(`stamp-${i}`) });
  }
  const ctx = {
    createRadialGradient: () => ({ addColorStop() {} }),
    drawImage(image) { if (image === wordmark) logos.push(this.globalAlpha); },
    save() {}, restore() {}, fillRect() {}, translate() {}, scale() {},
  };
  await app.appendEndCard({ width, height, getContext: () => ctx }, async (duration, fps, paint) => {
    assert.equal(duration, 3400);
    assert.equal(fps, 30);
    paint(319);
    assert.deepEqual(stamped, []);
    paint(320);
    assert.deepEqual(stamped, ['stamp-0']);
    paint(1070);
    assert.deepEqual(stamped, ['stamp-0']);
    paint(1820);
    assert.deepEqual(stamped, ['stamp-0', 'stamp-6']);
    assert.deepEqual(logos, []);
    paint(3400);
    assert.equal(stamped.length, 2);
    assert.deepEqual(logos, [1]);
  });
  assert.equal(trailCanvas.width, 0);
});

test('the end-card car stamps unfold onto the same uniformly scaled course as the line', async () => {
  const { groundGuideForTilt, createGroundProjection } = runInContext(
    perspectiveSource + '\n({ groundGuideForTilt, createGroundProjection })', createContext({}),
  );
  const stamps = [];
  const app = createApp({ onCanvasDraw(canvas, source, ctx) {
    if (source?.stamp) stamps.push({ number: source.stamp, matrix: ctx.lastTransform });
  } });
  start(app);
  const tilt = app.element('groundAngle');
  tilt.value = '56';
  tilt.oninput();
  const guide = groundGuideForTilt(width, height, 56);
  const projection = createGroundProjection(guide.corners, guide.ratio);
  const floor = [[100, 50], [220, 50], [220, 170], [100, 170], [135, 170]];
  for (const [i, [x, y]] of floor.entries()) {
    const screen = projection.toImage(x, y);
    const t = i * .1 + (i >= 3 ? .5 : 0);
    app.track().samples.push({ ...screen, angleObservation: { x, y }, t, trackingValid: i !== 3,
      sprite: { ...screen, canvas: { stamp: i + 1 }, w: 24, h: 14 } }, { t: t + .03 }, { t: t + .06 });
  }
  const ctx = {
    createRadialGradient: () => ({ addColorStop() {} }),
    save() {}, restore() {}, drawImage() {}, fillRect() {}, translate() {}, scale() {}, fillText() {},
  };
  await app.appendEndCard({ width, height, getContext: () => ctx }, async (_, __, paint) => {
    paint(550);
    assert.deepEqual(stamps.map(stamp => stamp.number), [1, 2]);
    assert.ok(stamps.every(stamp => !stamp.matrix));
    paint(1450);
    const midway = stamps.find(stamp => stamp.matrix).matrix;
    stamps.length = 0;
    paint(3400);
    assert.deepEqual(stamps.map(stamp => stamp.number), [1, 2, 3, 5]);
    const [first, second, third] = stamps.map(stamp => ({ x: stamp.matrix[4], y: stamp.matrix[5] }));
    const horizontal = second.x - first.x;
    const vertical = third.y - second.y;
    assert.ok(Math.abs(horizontal - height * .68) < 1e-6 && Math.abs(horizontal - vertical) < 1e-6);
    assert.ok(Math.abs((first.x + second.x) / 2 - width / 2) < 1e-6);
    assert.ok(Math.abs((first.y + third.y) / 2 - height * .44) < 1e-6);
    const original = projection.toImage(...floor[0]);
    assert.ok(Math.abs(midway[4] - (original.x + first.x) / 2) < 1e-6);
    assert.ok(Math.abs(midway[5] - (original.y + first.y) / 2) < 1e-6);
  });
});

test('the first frame shows the banner wordmark and the car cutout while the ink trail animates in', () => {
  const images = [], letters = [], inkWidths = [];
  const gradient = { addColorStop() {} };
  function createCanvas() {
    const ctx = {
      globalAlpha: 1,
      createRadialGradient: () => gradient, createLinearGradient: () => gradient, createPattern: () => null,
      save() {}, restore() {}, beginPath() {}, rect(x, y, w) { inkWidths.push(w); },
      clip() {}, moveTo() {}, bezierCurveTo() {}, stroke() {},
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
  const introSprite = { ...sprite, canvas: { width: 256, height: 160 } };
  const wordmark = { width: 860, height: 234 };
  for (const [width, height] of [[1280, 720], [720, 1280]]) {
    const intro = createIntroCard({ width, height }, { sprite, introSprite, heading: .5 }, wordmark);
    intro.paint(0);
    assert.deepEqual(letters, []);
    const firstCars = images.splice(0);
    assert.deepEqual(firstCars.map(car => car.image), [introSprite.canvas, wordmark]);
    assert.ok(Math.abs(firstCars[1].h / firstCars[1].w - wordmark.height / wordmark.width) < 1e-10);
    assert.ok(firstCars.every(({ alpha }) => alpha === 1));
    assert.ok(firstCars.every(({ x, y, w, h }) => x >= 0 && y >= 0 && x + w <= width && y + h <= height));
    intro.paint(900);
    assert.deepEqual(letters, []);
    const cars = images.splice(0).filter(image => image.alpha === 1);
    assert.deepEqual(cars, firstCars);
    assert.deepEqual(inkWidths.splice(0), [0, width]);
  }
});

test('the opening draws the line the car drove in ink, pressed harder where it slid, in place of the car', () => {
  const images = [], letters = [], strokes = [];
  const gradient = { addColorStop() {} };
  function createCanvas() {
    let from;
    const ctx = {
      createRadialGradient: () => gradient, createLinearGradient: () => gradient, createPattern: () => null,
      save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, bezierCurveTo() {}, stroke() {},
      translate() {}, rotate() {}, fillRect() {},
      moveTo(x, y) { from = [x, y]; },
      lineTo(x, y) { strokes.push({ from, to: [x, y], width: this.lineWidth, color: this.strokeStyle }); },
      drawImage(image) { images.push(image); },
      fillText(text, x, y) { letters.push({ text, x, y }); },
    };
    return { getContext: () => ctx };
  }
  const createIntroCard = runInContext(introCardSource + '\ncreateIntroCard', createContext({
    document: { createElement: createCanvas },
  }));
  const sprite = { w: 64, h: 40, canvas: { width: 64, height: 40 } };
  const wordmark = { width: 860, height: 234 };
  // A straight run of three seconds: no slide in the first half, 70 degrees in the second.
  const points = Array.from({ length: 91 }, (_, i) => ({ t: i / 30, x: i / 10, z: 0 }));
  const slides = points.map(({ t }) => t < 1.5 ? 0 : 70);
  for (const [width, height] of [[1280, 720], [720, 1280]]) {
    const intro = createIntroCard({ width, height }, { sprite, heading: .5 }, wordmark, { course: { points }, slides, peak: 87.6 });
    intro.paint(0);
    assert.equal(strokes.length, 0);
    assert.deepEqual(images.splice(0), [wordmark]);
    assert.deepEqual(letters.splice(0).map(letter => letter.text), ['MAX 88°']);
    intro.paint(450);
    const partly = strokes.splice(0);
    assert.ok(partly.length > 0);
    intro.paint(900);
    const whole = strokes.splice(0);
    assert.ok(whole.length > partly.length);
    assert.ok(whole.every(({ from, to }) => [from, to].every(([x, y]) => x >= 0 && x <= width && y >= 0 && y <= height)));
    // The line itself is drawn once for each stretch, wider where the car slid, and those stretches come last.
    const body = whole.filter(stroke => stroke.width === Math.max(...whole.map(other => other.width)));
    assert.equal(body.length, 46);
    assert.ok(body.every(stroke => stroke.color === gradient) && whole.at(-1).color === gradient);
    const left = whole.filter(({ to }) => to[0] < Math.min(...body.map(stroke => stroke.from[0])));
    assert.ok(left.length > 0 && left.every(stroke => stroke.width < body[0].width / 2));
    // The car cut from the video is not drawn at any moment.
    assert.deepEqual(images.splice(0), [wordmark, wordmark]);
    const [{ x, y }] = letters.splice(0);
    assert.ok(x > 0 && x < width / 2 && y > 0 && y < height);
  }
});

test('the opening car uses a bounded crop of the original video with the selection mask', () => {
  const operations = [];
  const ctx = {
    drawImage(...args) { operations.push({ blend: this.globalCompositeOperation, args }); },
  };
  const captureIntroSprite = runInContext(introCardSource + '\ncaptureIntroSprite', createContext({
    document: { createElement: () => ({ getContext: () => ctx }) },
  }));
  const video = {};
  const sprite = { w: 1280, h: 640, canvas: { width: 160, height: 80 } };
  const crop = captureIntroSprite(video, sprite, -10, 120);
  assert.equal(crop.canvas.width, 1024);
  assert.equal(crop.canvas.height, 512);
  assert.deepEqual(operations, [
    { blend: undefined, args: [video, -10, 120, 1280, 640, 0, 0, 1024, 512] },
    { blend: 'destination-in', args: [sprite.canvas, 0, 0, 1024, 512] },
  ]);
  assert.equal(captureIntroSprite(video, { ...sprite, w: 160, h: 80 }, 0, 0), null);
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
  const track = app.track();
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
  start(app);
  const track = app.track();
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
  start(app);
  const track = app.track();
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
  start(app);
  const track = app.track();
  const renderer = app.createDriveFrameRenderer();
  const image = recordSpriteFrame(app, renderer, track, 0, 50, 0);
  const background = app.analysisBackground();
  let fellBack = false;
  await app.exportWith(async () => {
    throw new Error('simulated decoder failure');
  }, async () => {
    fellBack = true;
    assert.equal(app.analysisBackground(), background);
    assert.equal(app.track(), null);
    assert.equal(app.preparedVideo(), null);
    assert.equal(image.width, 0);
    assert.equal(track.samples[0].sprite, null);
  });
  assert.ok(fellBack);
  assert.equal(warnings.length, 1);
});

test('the live preview can follow every drawn frame', () => {
  const app = createApp();
  const renderer = app.createDriveFrameRenderer({ paint: () => true }, 30);
  const ctx = { canvas: {}, save() {}, restore() {}, fillText() {}, strokeText() {}, measureText: () => ({ width: 10 }), beginPath() {}, roundRect() {}, fill() {}, fillRect() {} };
  for (let i = 0; i < 6; i++) assert.equal(renderer.paintRecording(ctx, renderer.prepare(i / 30), { copyPreview: true, introElapsed: Infinity }), true);
});

test('the onboard shot option opens again once an export has finished or failed', async () => {
  const app = createApp({ mockVideoSource: quietSource, warn() {} });
  await app.element('file').onchange({ target: { files: [new File(['source'], 'drive.mov')] } });
  app.addCar({ x: 40, y: 40, w: 60, h: 30 }, shape, heading, null);
  const option = app.element('onboardCuts');
  for (const result of [() => new Blob(['finished video'], { type: 'video/mp4' }), () => { throw new Error('failed'); }]) {
    await app.analyzeWith(async () => {
      option.disabled = true;
      return result();
    });
    assert.equal(option.disabled, false);
  }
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

test('real-time recording captures the painted opening and returns its last chunk', async () => {
  let streamStops = 0, recorderStops = 0;
  const openingFrame = {};
  let painted;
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
    width: 640, height: 240,
    getContext: () => ({ drawImage(frame) { painted = frame; } }),
    captureStream() {
      assert.equal(painted, openingFrame);
      return { getTracks: () => [{ stop() { streamStops++; } }] };
    },
  };
  const recording = app.openRealtimeRecorder(canvas, 'video/mp4', 30, openingFrame);
  const output = await recording.finish();
  assert.equal(output.type, 'video/mp4');
  assert.equal(await output.text(), 'test video');
  recording.close();
  recording.close();
  assert.equal(recorderStops, 1);
  assert.equal(streamStops, 1);
  assert.equal(canvas.width, 0);
});

test('repeat exports reuse one background for the source video even after changing car and tilt', async () => {
  const mockVideoSource = quietSource;
  const app = createApp({ mockVideoSource, warn() {} });
  const file = app.element('file');
  const selectCar = () => app.addCar({ x: 40, y: 40, w: 60, h: 30 }, shape, heading, null);
  let preparations = 0;
  const prepareBackground = async () => ({ preparation: ++preparations });
  async function exportVideo(prepared) {
    await app.analyzeWith(async () => {
      assert.equal(app.analysisBackground().preparation, prepared);
      return new Blob(['finished video'], { type: 'video/mp4' });
    }, { prepareBackground });
    assert.ok(app.preparedVideo());
    assert.equal(app.analysisBackground(), null);
  }

  file.files = [{ name: 'same-name.mp4' }];
  await file.onchange({ target: file });
  selectCar();
  await exportVideo(1);
  app.element('adjustOutput').onclick();
  selectCar();
  const tilt = app.element('groundAngle');
  tilt.value = '20';
  tilt.oninput();
  await exportVideo(1);
  assert.equal(preparations, 1);

  file.files = [{ name: 'same-name.mp4' }];
  await file.onchange({ target: file });
  selectCar();
  await exportVideo(2);
  assert.equal(preparations, 2);
});

test('export controls recover after a failed repeat and a replacement clears the old result', async () => {
  const mockVideoSource = quietSource;
  const app = createApp({ mockVideoSource, warn() {} });
  const file = app.element('file');
  file.files = [{ name: 'first.mp4', size: 20 }];
  await file.onchange({ target: file });
  const analyze = app.element('analyze'), save = app.element('webm');
  const adjust = app.element('adjustOutput'), returnToOutput = app.element('returnToOutput');
  const sourceView = app.element('sourceView'), outputView = app.element('outputView');
  const preview = app.element('outputPreview'), player = app.element('outputVideo');
  assert.equal(analyze.disabled, true);
  assert.equal(analyze.hidden, true);
  assert.equal(save.disabled, true);
  assert.equal(adjust.hidden, true);
  assert.equal(sourceView.hidden, false);
  assert.equal(outputView.hidden, true);
  assert.equal(app.element('setupStatus').textContent, '車体の中央をタップしてください。');
  assert.deepEqual(app.scrollTargets.splice(0), ['box']);
  app.addCar({ x: 40, y: 40, w: 60, h: 30 }, shape, heading, null);
  assert.equal(analyze.hidden, false);
  assert.equal(app.element('analyzeLabel').textContent, '走りを描く');
  assert.equal(app.element('setupStatus').textContent, '車体を選択しました。');

  const first = new Blob(['first result']);
  const recordTimeline = () => app.bringPreviewIntoView();
  await app.analyzeWith(async () => {
    assert.equal(file.disabled, true);
    assert.equal(analyze.disabled, true);
    assert.equal(save.disabled, true);
    assert.deepEqual(app.scrollTargets, ['box']);
    recordTimeline();
    return first;
  }, { poster: 'data:image/jpeg;base64,opening', driveStart: .9 });
  assert.equal(save.disabled, false);
  assert.equal(app.preparedVideo(), first);
  assert.equal(preview.hidden, false);
  assert.deepEqual(app.scrollTargets, ['box', 'outputPreview']);
  assert.equal(adjust.hidden, false);
  assert.equal(sourceView.hidden, true);
  assert.equal(outputView.hidden, false);
  let focusOptions;
  analyze.focus = options => { focusOptions = options; };
  // The 3D replay keeps its own time, with the sound of the original video. Only one of the two plays at a time.
  const clock = app.element('replayClock');
  assert.equal(clock.loop, true);
  assert.notEqual(player.loop, true);
  player.paused = false;
  clock.paused = false;
  clock.onplay();
  assert.equal(player.paused, true);
  player.paused = false;
  player.onplay();
  assert.equal(clock.paused, true);
  clock.paused = false;
  adjust.onclick();
  assert.equal(player.paused, true);
  assert.equal(clock.paused, true);
  assert.equal(focusOptions.preventScroll, true);
  assert.equal(app.scrollTargets.pop(), 'box');
  assert.equal(sourceView.hidden, false);
  assert.equal(outputView.hidden, true);
  assert.equal(returnToOutput.hidden, false);
  assert.equal(analyze.disabled, false);
  assert.equal(app.element('analyzeLabel').textContent, 'この設定で作り直す');
  assert.equal(app.preparedVideo(), first);
  assert.equal(preview.hidden, false);
  assert.equal(player.currentTime, 0);
  assert.equal(player.poster, 'data:image/jpeg;base64,opening');
  assert.equal(app.videoUrls.get(player.src), first);
  player.error = new Error('preview failed');
  player.onerror();
  assert.match(app.element('outputPreviewStatus').textContent, /完成した動画は保存できます/);
  await save.onclick();
  assert.deepEqual(app.downloads, [{ href: player.src, filename: 'drift-afterimage.mp4' }]);
  assert.equal(app.videoUrls.get(app.downloads[0].href), first);
  returnToOutput.onclick();
  assert.equal(sourceView.hidden, true);
  assert.equal(outputView.hidden, false);
  assert.equal(app.scrollTargets.pop(), 'outputPreview');
  adjust.onclick();
  assert.equal(app.scrollTargets.pop(), 'box');
  await app.analyzeWith(async () => {
    assert.deepEqual(app.scrollTargets, ['box', 'outputPreview', 'box']);
    const box = app.element('box');
    const visibleBounds = box.getBoundingClientRect;
    box.getBoundingClientRect = () => ({ top: -height, bottom: 0 });
    recordTimeline();
    box.getBoundingClientRect = visibleBounds;
    throw new Error('export failed');
  });
  assert.equal(file.disabled, false);
  assert.equal(analyze.disabled, false);
  assert.equal(save.disabled, true);
  assert.equal(adjust.hidden, true);
  assert.equal(app.preparedVideo(), null);
  assert.deepEqual(app.scrollTargets, ['box', 'outputPreview', 'box', 'box']);
  assert.equal(preview.hidden, true);
  assert.equal(app.videoUrls.size, 0);
  assert.equal(player.paused, true);
  assert.equal(clock.src, undefined);
  assert.equal(app.element('outputPreviewStatus').textContent, '');

  await app.analyzeWith(async () => {
    recordTimeline();
    return new Blob(['retry result']);
  });
  assert.equal(save.disabled, false);
  assert.equal(preview.hidden, false);
  assert.deepEqual(app.scrollTargets, ['box', 'outputPreview', 'box', 'box', 'box', 'outputPreview']);
  assert.equal(player.currentTime, 0);
  file.files = [{ name: 'second.mp4', size: 24 }];
  await file.onchange({ target: file });
  assert.equal(app.preparedVideo(), null);
  assert.equal(analyze.disabled, true);
  assert.equal(save.disabled, true);
  assert.equal(file.disabled, false);
  assert.equal(app.element('sourceTime').disabled, false);
  assert.equal(preview.hidden, true);
  assert.equal(player.src, undefined);
  assert.equal(app.videoUrls.size, 0);
});

test('mobile save opens the device menu for the finished MP4 and respects cancellation', async () => {
  for (const userAgent of ['Mozilla/5.0 (iPhone)', 'Mozilla/5.0 (Android) Chrome']) {
    const shared = [];
    const navigator = {
      userAgent,
      canShare: ({ files }) => files[0].type === 'video/mp4',
      async share({ files }) { shared.push(files[0]); },
    };
    const mockVideoSource = quietSource;
    const app = createApp({ mockVideoSource, navigator });
    const file = app.element('file');
    file.files = [{ name: 'source.mp4', size: 20 }];
    await file.onchange({ target: file });
    app.addCar({ x: 40, y: 40, w: 60, h: 30 }, shape, heading, null);
    await app.analyzeWith(async () => new Blob(['finished video'], { type: 'video/mp4' }));
    const save = app.element('webm');
    const saving = save.onclick();
    assert.equal(save.disabled, true);
    assert.match(app.element('saveStatus').textContent, /保存先を選んでください/);
    await saving;
    assert.equal(save.disabled, false);
    assert.equal(shared[0].name, 'drift-afterimage.mp4');
    assert.equal(await shared[0].text(), 'finished video');
    assert.equal(app.downloads.length, 0);
    assert.match(app.element('saveStatus').textContent, /選択した保存先/);

    navigator.share = async () => { throw new DOMException('Cancelled', 'AbortError'); };
    await save.onclick();
    assert.equal(app.downloads.length, 0);
    assert.equal(app.element('saveStatus').textContent, '');

    navigator.share = async () => { throw new DOMException('Unavailable', 'NotAllowedError'); };
    await save.onclick();
    assert.equal(app.downloads[0].filename, 'drift-afterimage.mp4');
  }
});

test('the garage is there for everyone: an address cannot turn it off, and what an older page left on the device is not read', async () => {
  // The page once kept "off" on a device that was sent to ?3d=off, and hid the garage and the kept drives from then on.
  const stored = new Map([['drift-echo-3d', 'off']]), asked = [];
  const localStorage = { getItem: key => (asked.push(key), stored.get(key) ?? null),
    setItem: (key, value) => (asked.push(key), stored.set(key, value)), removeItem: key => (asked.push(key), stored.delete(key)) };
  const kept = [{ id: 'one', photo: 'data:image/jpeg;base64,AA==', saved: 1, duration: 9, version: 1 }];
  for (const address of ['', '?3d=off', '?lang=en&3d=off', '?3d']) {
    let listed = 0;
    // The photos of the kept drives are for the wall of the garage, and never arrive here.
    const app = createApp({ localStorage, address, Image: class {},
      mockDriveCollection: { available: true, async list() { listed++; return kept; } } });
    // The drives kept on the device are read, and the way back to them is shown.
    app.element('keptDrives').hidden = true;
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(listed, 1, address);
    assert.equal(app.element('keptGarage').hidden, false, address);
    const [x, y] = carPosition(0);
    app.addCar({ x: x - 33, y: y - 28, w: 66, h: 56 }, shape, heading, null);
    // The way into the garage is beside the chosen car, as for anyone.
    assert.equal(app.element('analyze').hidden, false, address);
    assert.equal(app.element('driveReplay').hidden, false, address);
    assert.equal(app.element('keptGarage').hidden, false, address);
  }
  assert.equal(asked.includes('drift-echo-3d'), false);
  assert.equal(stored.get('drift-echo-3d'), 'off');
});

test('the 3D effect is offered to everyone, whatever the address says', () => {
  const app = createApp();
  assert.notEqual(app.element('shiftTab').hidden, true);
  app.element('shiftTab').onclick();
  assert.equal(app.element('visualMode').value, 'shift');
  assert.equal(app.element('analyzeLabel').textContent, '動画を作る');
  app.element('autoTab').onclick();
  assert.equal(app.element('visualMode').value, 'auto');
  assert.notEqual(app.element('analyzeLabel').textContent, '動画を作る');

  // An address that once turned the garage off changes nothing, and an edit saved with the effect opens with it.
  for (const address of ['?3d=off']) {
    const plain = createApp({ address });
    assert.notEqual(plain.element('shiftTab').hidden, true);
    plain.element('shiftTab').onclick();
    assert.equal(plain.element('visualMode').value, 'shift');
    plain.element('autoTab').onclick();
    plain.applyEditEffects({ ...plain.readEditEffects(), mode: 'shift' });
    assert.equal(plain.element('visualMode').value, 'shift');
  }
});

test('the 3D effect sizes the car as a share of the automatic fit, and keeps the share with the edit', () => {
  const app = createApp();
  const size = app.element('shiftSize'), shown = app.element('shiftSizeVal');
  const fitted = { scale: .8, surroundings: 'video' }, camera = app.element('shiftCamera');
  // It is one take unless the cuts of the monitor are chosen.
  camera.value = 'tour';
  assert.deepEqual(JSON.parse(JSON.stringify(app.shiftEffectSettings(fitted))), { ...fitted, smoke: true, tour: true, cameras: [] });
  camera.value = 'cuts';
  assert.deepEqual(JSON.parse(JSON.stringify(app.shiftEffectSettings(fitted))),
    { ...fitted, smoke: true, tour: false, cameras: ['monitor', 'monitor', 'monitor'] });
  const chosen = app.readEditEffects();
  camera.value = 'tour';
  app.applyEditEffects(chosen);
  assert.equal(camera.value, 'cuts');
  // An edit saved before there was a choice was made with the cuts, and opens that way.
  camera.value = 'tour';
  app.applyEditEffects({ ...chosen, shiftCamera: undefined });
  assert.equal(camera.value, 'cuts');
  size.value = '125';
  size.oninput({ target: size });
  assert.equal(shown.textContent, '自動の 125%');
  assert.equal(app.shiftEffectSettings(fitted).scale, 1);

  const saved = app.readEditEffects();
  assert.equal(saved.sliders.shiftSize, '125');
  size.value = '100';
  size.oninput({ target: size });
  assert.equal(shown.textContent, '自動');
  app.applyEditEffects(saved);
  assert.equal(size.value, '125');
  assert.equal(shown.textContent, '自動の 125%');
  // An edit saved before the slider existed opens with the automatic size.
  const { shiftSize, ...sliders } = saved.sliders;
  app.applyEditEffects({ ...saved, sliders });
  assert.equal(size.value, '100');
  assert.equal(shown.textContent, '自動');
});

// A picture of a floor with lines on it, seen at a tilt: `floorLines` are [x0, y0, x1, y1] on the floor, in the units of
// the tilt guide, drawn two pixels wide in a darker gray.
function tiltedFloorPicture(perspective, W, H, degrees, direction, floorLines) {
  const { groundGuideForTilt, createGroundProjection } = perspective;
  const guide = groundGuideForTilt(W, H, degrees, direction);
  const floor = createGroundProjection(guide.corners, guide.ratio);
  const p = new Uint8ClampedArray(W * H * 4).fill(190);
  for (const [x0, y0, x1, y1] of floorLines) {
    for (let step = 0; step <= 4000; step++) {
      const at = floor.toImage(x0 + (x1 - x0) * step / 4000, y0 + (y1 - y0) * step / 4000);
      if (!at) continue;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const x = Math.round(at.x) + dx, y = Math.round(at.y) + dy;
        if (x >= 0 && y >= 0 && x < W && y < H) p.fill(70, (y * W + x) * 4, (y * W + x) * 4 + 3);
      }
    }
  }
  return { W, H, scale: 1, p, floor };
}

test('a floor seen from low down gives its tilt from lines that are only roughly square', () => {
  const perspective = runInContext(
    perspectiveSource + '\n({ groundGuideForTilt, createGroundProjection, estimateLineTilt })', createContext({}));
  const W = 640, H = 360, degrees = 62;
  const { floor } = tiltedFloorPicture(perspective, W, H, degrees, 0, []);
  const middle = floor.toGround(W / 2, H / 2), unit = floor.toGround(W / 2 + 60, H / 2).x - middle.x;
  // The sides of a mat of cloth, each lying two degrees off on the floor, one way and the other.
  const mat = [[-3, -2, 3, -2], [-3, 2, 3, 2], [-3, -2, -3, 2], [3, -2, 3, 2], [-1, -2, -1, 2], [1, -2, 1, 2], [-3, 0, 3, 0]].map(([x0, y0, x1, y1], index) => {
    const turn = (index % 2 ? 2 : -2) * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = (x1 - x0) / 2, dy = (y1 - y0) / 2;
    const ex = dx * cos - dy * sin, ey = dx * sin + dy * cos;
    return [middle.x + (mx - ex) * unit, middle.y + (my - ey) * unit, middle.x + (mx + ex) * unit, middle.y + (my + ey) * unit];
  });
  const found = perspective.estimateLineTilt(tiltedFloorPicture(perspective, W, H, degrees, 0, mat));
  assert.ok(found, 'nothing found');
  assert.ok(Math.abs(found.angle - degrees) <= 5 && Math.abs(found.direction) <= 5, `found ${found.angle}@${found.direction}`);
});

test('the lines of a floor give its tilt, also where a mat runs out of the picture', () => {
  const perspective = runInContext(
    perspectiveSource + '\n({ groundGuideForTilt, createGroundProjection, estimateLineTilt, findFloorLines })', createContext({}));
  const W = 640, H = 360;
  for (const [degrees, direction] of [[42, 0], [30, 10], [55, -8]]) {
    // Where the middle of the picture lies on the floor, and a mat about it whose left end is out of the picture.
    const { floor } = tiltedFloorPicture(perspective, W, H, degrees, direction, []);
    const middle = floor.toGround(W / 2, H / 2), unit = floor.toGround(W / 2 + 60, H / 2).x - middle.x;
    const at = (x, y) => [middle.x + x * unit, middle.y + y * unit];
    const mat = [[-9, -2, 4, -2], [-9, 2, 4, 2], [4, -2, 4, 2], [-9, -1, 3, -1], [1, -2, 1, 2], [-2, -2, -2, 2]]
      .map(([x0, y0, x1, y1]) => [...at(x0, y0), ...at(x1, y1)]);
    const frame = tiltedFloorPicture(perspective, W, H, degrees, direction, mat);
    const found = perspective.estimateLineTilt(frame);
    assert.ok(found, `${degrees}@${direction}: nothing found`);
    assert.ok(Math.abs(found.angle - degrees) <= 3, `${degrees}@${direction}: found ${found.angle}@${found.direction}`);
    assert.ok(Math.abs(found.direction - direction) <= 5, `${degrees}@${direction}: found ${found.angle}@${found.direction}`);
    assert.equal(found.exact, true);
    assert.ok(found.marker.segments.length >= 4);
  }
});

test('lines that all run one way leave the floor falling straight away, and lines across the picture give no tilt', () => {
  const perspective = runInContext(
    perspectiveSource + '\n({ groundGuideForTilt, createGroundProjection, estimateLineTilt, findFloorLines })', createContext({}));
  const W = 640, H = 360;
  const { floor } = tiltedFloorPicture(perspective, W, H, 35, 0, []);
  const middle = floor.toGround(W / 2, H / 2), unit = floor.toGround(W / 2 + 60, H / 2).x - middle.x;
  // Boards that run away from the camera, with two marks that lie askew over them.
  const boards = [-4, -2, 0, 2, 4].map(x => [middle.x + x * unit, middle.y - 9 * unit, middle.x + x * unit, middle.y + 6 * unit]);
  const marks = [[-1.8, -1.2, -.2, -.8], [.2, .8, 1.8, 1.2]].map(([x0, y0, x1, y1]) =>
    [middle.x + x0 * unit, middle.y + y0 * unit, middle.x + x1 * unit, middle.y + y1 * unit]);
  for (const drawn of [[...boards, ...marks], boards]) {
    const found = perspective.estimateLineTilt(tiltedFloorPicture(perspective, W, H, 35, 0, drawn));
    assert.ok(Math.abs(found.angle - 35) <= 3, `found ${found.angle}@${found.direction}`);
    assert.equal(found.direction, 0);
  }
  // Lines across the picture lie side by side at any tilt, and one line askew to them is square to nothing: a straight
  // of the course was once taken for the end of its mat.
  const across = [-2, -1, 1, 2].map(y => [middle.x - 9 * unit, middle.y + y * unit, middle.x + 9 * unit, middle.y + y * unit]);
  const askew = [middle.x + 1, middle.y - 1.8 * unit, middle.x + 3 * unit, middle.y - .2 * unit];
  assert.equal(perspective.estimateLineTilt(tiltedFloorPicture(perspective, W, H, 35, 0, [...across, askew])), null);
  assert.equal(perspective.estimateLineTilt(tiltedFloorPicture(perspective, W, H, 35, 0, across)), null);
  assert.equal(perspective.estimateLineTilt(tiltedFloorPicture(perspective, W, H, 35, 0, [])), null);
});

// The whole page with kept drives to play as a medley. Only the drawing is left out: the viewer notes what it is given.
async function medleyPage({ ids = ['new', 'old'], dressed = false, DriftAudio } = {}) {
  const written = [], courses = [], places = [], looks = { new: { replayCarType: 'fd3s', replayPaintId: 'red'}, old: { replayCarType: 'sedan', replayPaintId: 'white' } };
  const collection = { available: true, list: async () => ids.map(id => ({ id, duration: 5, saved: 0, photo: '' })),
    read: async id => id.startsWith('gone') ? null : { id, samples: [], duration: 5, effects: { ...looks[id] }, background: { id } },
    ...Object.fromEntries(['save', 'choose', 'picture', 'remove'].map(name => [name, async (...given) => { written.push([name, ...given]); if (name === 'save') return 'kept'; }])) };
  const waiting = new Set();
  const clock = { performance, setTimeout(run, ms) { const timer = { run, ms }; waiting.add(timer); return timer; }, clearTimeout: timer => waiting.delete(timer) };
  const app = createApp({ mockVideoSource: quietSource, mockEditHistory: noHistory, savedCourse: { duration: 5, points: [] }, Image: class {}, mockDriveCollection: collection, clock, DriftAudio });
  const sound = app.element('replayClock'), panel = app.element('driveReplay'), canvas = app.element('replay3d'), stage = app.element('replayStage');
  Object.assign(sound, { duration: 5, volume: 1, plays: [], async play() { this.paused = false; this.plays.push(this.src); } });
  Object.assign(app.driveReplayViewer, { settle: place => places.push(place), fit() {}, act() {},
    setCourse(load, background) { courses.push(load ? background.id : null); panel.open = false; given = load; course = undefined; },
    previewCar() {}, drawPlaceTo() { pictured.push(course); dressedAs.push(app.element('replayCarType').value); return () => null; } });
  const pictured = [], dressedAs = [];
  let given = null, course;
  // Where the car is not `dressed`, no photo of it is taken yet.
  Object.defineProperties(app.driveReplayViewer, { dressed: { value: dressed }, course: { get: () => course } });
  app.element('replayPlay').click = () => sound.play();
  panel.ontoggle = () => { canvas.hidden = false; course ??= given?.(); };
  const wall = Object.assign(app.element('keptDrives'), { hidden: true, children: [], append(...added) { this.children.push(...added); }, replaceChildren() { this.children = []; } });
  const settled = async () => { for (let i = 0; i < 60; i++) await null; };
  await settled();
  // Lets the fades pass, and nothing longer.
  const fade = async () => { for (const timer of [...waiting]) if (timer.ms <= 500) { waiting.delete(timer); timer.run(); } await settled(); };
  const later = async () => { for (const timer of [...waiting]) { waiting.delete(timer); timer.run(); } await settled(); };
  const over = async () => { sound.currentTime = 5; sound.heard.timeupdate(); await fade(); await fade(); };
  return { app, written, courses, places, sound, panel, stage, wall, settled, fade, later, over, ids, pictured, dressedAs };
}

test('a medley from the first page shows each drive as it was kept, writes nothing, and comes back to the photos', async () => {
  const it = await medleyPage({ ids: ['new', 'gone', 'old'], dressed: true }), { app, sound, courses, wall, settled } = it;
  // What the page has chosen nothing for is not there yet, and is afterwards as it always begins.
  const before = JSON.parse(JSON.stringify(app.readEditEffects())), start = app.outputStart();
  app.element('keptGarage').onclick();
  const button = wall.children[0].children[0];
  assert.equal(button.className, 'medleyStart');
  button.onclick();
  // The sound is started in the tap, on nothing yet.
  assert.equal(sound.plays.length, 1);
  assert.equal(app.element('driveReplay').hidden, false);
  await settled();
  assert.deepEqual([app.keptNow(), app.element('replayCarType').value, app.garage.paintId, sound.loop], ['new', 'fd3s', 'red', false]);
  const urls = app.videoUrls.size;
  for (let lap = 0; lap < 5; lap++) {
    await it.over();
    assert.deepEqual([app.keptNow(), app.element('replayCarType').value, app.garage.paintId], lap % 2 ? ['new', 'fd3s', 'red'] : ['old', 'sedan', 'white']);
    // One sound at a time, which is the one that plays.
    assert.deepEqual([app.videoUrls.size, sound.src, sound.plays.at(-1), sound.paused], [urls, app.clockSound(), app.clockSound(), false]);
  }
  // Also once all that waits for its time has had it, as a photo that is taken anew does.
  await it.later();
  await it.later();
  assert.deepEqual(it.written, []);
  // The drive before is always put away ahead of the next.
  assert.deepEqual(courses.slice(-4), [null, 'new', null, 'old']);
  app.garageScreen.leave();
  await settled();
  assert.deepEqual([app.keptNow(), courses.at(-1), sound.src, app.videoUrls.size, sound.loop, wall.hidden], [null, null, undefined, urls - 1, true, false]);
  assert.deepEqual([{ ...JSON.parse(JSON.stringify(app.readEditEffects())), ...before }, app.outputStart()], [JSON.parse(JSON.stringify(app.readEditEffects())), start]);
  assert.deepEqual(it.written, []);
});

test('a medley from the garage of a kept drive goes back into that garage, and one with nothing left to play to the photos', async () => {
  const it = await medleyPage(), { app, settled, panel } = it;
  await app.showKeptDrive('old');
  panel.open = true;
  const before = JSON.stringify(app.readEditEffects()), dust = app.element('replayRallySmoke');
  dust.checked = false;
  app.garage.playMedley();
  await settled();
  // A place of earth on the way turns the dust on.
  dust.checked = true;
  assert.deepEqual([app.keptNow(), app.element('replayCarType').value], ['new', 'fd3s']);
  app.garageScreen.leave();
  await settled();
  assert.deepEqual([app.keptNow(), JSON.stringify(app.readEditEffects()), panel.open, it.sound.loop, dust.checked], ['old', before, true, true, false]);
  assert.deepEqual(it.written, []);
  const none = await medleyPage({ ids: ['gone', 'gone too'] });
  none.app.garage.playMedley();
  await none.settled();
  assert.deepEqual([none.app.keptNow(), none.wall.hidden, none.panel.open, none.sound.src], [null, false, false, undefined]);
});

// The garage of a video that was just read, in a blue car with its sound from the second second on. The colors of the car and its
// sound come when the test says so.
async function readGarage(given = {}) {
  const waits = {}, heard = [], wait = name => new Promise(go => { waits[name] = go; });
  const it = await medleyPage({ ...given, dressed: true, DriftAudio: { async copyOriginalAudio(file, _duration, from) { heard.push(from, file.name); await wait('sound'); return null; } } }), { app } = it;
  const course = { duration: 9, points: [], own: true };
  app.applyEditEffects({ ...app.readEditEffects(), replayCarType: 'supra', replayPaintId: 'blue' });
  app.garage.restorePaint('blue');
  app.standRead({ course, car: { box: {}, shape: {}, heading: 0 }, background: { id: 'own' }, file: new File(['x'], 'own.mp4'), readings: new Map([[{}, wait('colors')]]) });
  it.panel.open = true;
  it.panel.ontoggle();
  assert.equal(app.driveReplayViewer.course, course);
  const saves = () => it.written.filter(([name]) => name === 'save').map(([, card, reading]) => [card.duration, reading.effects.replayCarType, reading.effects.replayPaintId]);
  const arrive = async name => { waits[name](null); await it.settled(); };
  return { ...it, course, heard, saves, arrive };
}

test('a drive that is being kept stays as it was set, though another takes the garage meanwhile', async () => {
  for (const away of ['medley', 'photo']) {
    const it = await readGarage(), { app } = it;
    const kept = app.keepShownDrive();
    // Asked for again, it is the same keeping.
    app.keepShownDrive();
    if (away === 'medley') app.garage.playMedley();
    else await app.showKeptDrive('new');
    await it.settled();
    if (away === 'photo') it.panel.ontoggle();
    assert.equal(app.element('replayCarType').value, 'fd3s');
    await it.arrive('colors');
    await it.arrive('sound');
    await kept;
    assert.deepEqual([it.saves(), it.heard], [[[9, 'supra', 'blue']], [2, 'own.mp4']], away);
    // Nor is a photo of the drive that is in the garage by then taken for it.
    assert.ok(it.pictured.length > 0 && it.pictured.every(shown => shown === it.course), away);
    if (away === 'medley') {
      await it.later();
      assert.deepEqual(it.written.filter(([name]) => name === 'picture'), []);
    }
  }
  // What is chosen for it while it is being kept goes with it.
  const it = await readGarage(), kept = it.app.keepShownDrive();
  it.app.element('replayCarType').value = 'sedan';
  await it.arrive('colors');
  await it.arrive('sound');
  await kept;
  assert.deepEqual(it.saves(), [[9, 'sedan', 'blue']]);
});

test('a medley from the garage of a video goes back into it, and its drive is kept then if it was not before', async () => {
  const it = await readGarage(), { app, course } = it;
  const before = JSON.stringify(app.readEditEffects());
  app.garage.playMedley();
  await it.settled();
  assert.equal(app.keptNow(), 'new');
  // The moment at which it would have been kept comes and goes in the medley.
  await it.over();
  app.garageScreen.leave();
  await it.settled();
  assert.deepEqual([app.keptNow(), app.driveReplayViewer.course, it.panel.open, JSON.stringify(app.readEditEffects()), app.outputStart(), it.sound.loop, it.sound.src],
    [null, course, true, before, 2, true, app.clockSound()]);
  assert.deepEqual(it.saves(), []);
  await it.later();
  await it.arrive('colors');
  await it.arrive('sound');
  assert.deepEqual(it.saves(), [[9, 'supra', 'blue']]);
  // Once it is kept, another medley does not keep it again.
  app.garage.playMedley();
  await it.settled();
  app.garageScreen.leave();
  await it.settled();
  await it.later();
  await it.later();
  assert.equal(it.saves().length, 1);
});

test('a car that is changed while its drive is being kept is the one that is kept, wherever one goes right after', async () => {
  const ways = {
    async stay() {},
    async 'leave the garage'(it) { it.app.garage.leave(); },
    async 'let go of the drive'(it) { it.app.garage.leave(); it.app.resetOutput(); },
    async 'make a video'(it) { it.app.garage.leave(); it.making = it.app.element('analyze').onclick(); },
    async 'open a photo'(it) { it.app.garage.leave(); await it.app.showKeptDrive('new'); it.panel.ontoggle(); },
    async 'play a medley'(it) { it.app.garage.playMedley(); await it.settled(); it.app.garageScreen.leave(); await it.settled(); },
    async 'come back from a medley once it is kept'(it) { it.app.garage.playMedley(); await it.settled(); await it.arrive('colors'); await it.arrive('sound'); it.app.garageScreen.leave(); await it.settled(); },
    async 'begin at the page a medley of nothing'(it) { it.app.garage.leave(); it.app.garage.playMedley(); await it.settled(); },
    async 'play a medley of nothing'(it) { it.app.garage.playMedley(); await it.settled(); },
    async 'stay in a medley'(it) { it.app.garage.playMedley(); await it.settled(); },
    async 'open another video'(it) { it.app.garage.leave(); it.app.openFile(new File(['y'], 'other.mp4')); it.app.resetOutput(); it.app.element('replayCarType').value = 's15'; },
  };
  const told = [], wanted = [];
  // The change comes while the colors of the car are read, or while its sound is.
  for (const waiting of ['colors', 'sound']) for (const [name, go] of Object.entries(ways)) {
    const it = await readGarage(name.endsWith('nothing') ? { ids: ['gone'] } : {}), { app } = it, kept = app.keepShownDrive();
    if (waiting === 'sound') await it.arrive('colors');
    app.element('replayCarType').value = 'sedan';
    await go(it);
    if (waiting === 'colors') await it.arrive('colors');
    await it.arrive('sound');
    await kept;
    const [, { origin }] = it.written.find(([what]) => what === 'save');
    // The photo is of this drive in this garage, with the car as it was left.
    told.push([name, waiting, ...it.saves().flat(), ...it.heard, origin.split('|')[0], it.pictured.every(shown => shown === it.course), it.dressedAs.at(-1)].join());
    wanted.push([name, waiting, 9, 'sedan', 'blue', 2, 'own.mp4', 'own.mp4', true, 'sedan'].join());
  }
  assert.deepEqual(told, wanted);
});

test('the photo of a drive is drawn once as it is kept, when the colors of its car are there', async () => {
  const it = await readGarage(), kept = it.app.keepShownDrive();
  assert.equal(it.pictured.length, 0);
  await it.arrive('colors');
  assert.equal(it.pictured.length, 1);
  await it.arrive('sound');
  await kept;
  assert.equal(it.pictured.length, 1);
});
