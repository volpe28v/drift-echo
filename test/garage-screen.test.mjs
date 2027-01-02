import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from '../test-support/page-context.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

// Enough of an element for the garage to build its trays from: it keeps what is put in it and what it is told.
function createNode(made = []) {
  const node = {
    hidden: false, className: '', textContent: '', dataset: {}, children: [], options: [], elements: [], attributes: {},
    style: { setProperty(name, value) { this[name] = value; } },
    classList: { names: new Set(), add(name) { this.names.add(name); }, remove(name) { this.names.delete(name); }, toggle() {} },
    get childElementCount() { return this.children.length; },
    append(...added) { this.children.push(...added); },
    replaceChildren(...added) { this.children = added; },
    after() {}, addEventListener(type, listener) { (this.listeners ??= {})[type] = listener; },
    focus() {}, click() { this.clicks = (this.clicks ?? 0) + 1; }, contains: () => false,
    setAttribute(name, value) { this.attributes[name] = value; },
    removeAttribute(name) { delete this.attributes[name]; },
    querySelector(selector) { return this.parts?.[selector] ?? (this.parts ??= {}, this.parts[selector] = createNode(made)); },
    querySelectorAll: () => [], cloneNode: () => createNode(made), getContext: () => ({}),
  };
  made.push(node);
  return node;
}

// `places` are the surroundings the page offers, where a test is about choosing among them.
function openGarage({ cards = [], places = [], floors = [], indexedDB, listen, navigator, ...options } = {}) {
  const made = [], found = {}, acts = [], saved = [], paints = [], calls = [];
  let studio, reader;
  const heardNow = () => 'blob:tires';
  const capture = { open: false, asked: [], start(asked) { this.asked.push(asked); return Promise.resolve(this.made ?? null); } };
  const find = id => found[id] ??= createNode(made);
  const viewer = {
    act: name => acts.push(name), attach(garage) { this.garage = garage; },
    setPaint: palette => paints.push(palette), setRealColor: on => calls.push(['real', on]),
    setDroneReadings: on => calls.push(['readings', on]), setCarType: type => calls.push(['type', type]), setCarKit: kit => { find('replayCarKit').value = kit; calls.push(['kit', kit]); }, setCarWing: wing => { find('replayCarWing').value = wing; calls.push(['wing', wing]); }, previewCar() {}, sync: () => calls.push(['sync']),
  };
  const clock = { paused: true, playbackRate: 1, heard: {}, addEventListener(type, listener) { this.heard[type] = listener; }, pause() { this.paused = true; calls.push(['pause']); }, play: async () => {} };
  const fullscreen = { open: false, staying: false, enter() { this.open = true; }, leave() { this.open = false; },
    stay(on) { this.staying = on; } };
  const context = {
    setUiText(element, key) { element.textContent = key; }, bindUiText(_element, render) { render(); }, uiText: key => key,
    createAnalysisScreen: given => reader = { open: false, show() { this.open = true; calls.push(['analysis']); }, close() { if (this.open) given.closed(); this.open = false; } },
    createShiftEditor: given => studio = { ...given, done: createNode(made), open(...given) { studio.given = given; calls.push(['studio']); }, dismiss() { calls.push(['dismiss']); } },
    createCaptureScreen: () => capture, getComputedStyle: () => ({ transform: 'none' }), setTimeout: () => 1, clearTimeout() {}, replayCarTypes: {}, replayCarOf: type => type === 'fd3s' ? { pods: {} } : {}, readLiveryMesh: () => [], findReplayWing: () => [],
    replayCarWings: ['own', 'none', 'gt3d', 'flat', 'hoop', 'duck'], replayWingsFor: type => type === 'yaris' ? ['own', 'none'] : ['own', 'none', 'gt3d', 'flat', 'hoop', 'duck'], uiLanguage: 'en', console, replayGarageStyles: { loft: {}, wood: {} }, indexedDB, navigator,
  };
  const sheet = { hidden: false, createElement: () => createNode(made), addEventListener: listen };
  const api = runInNewContext(readPageScripts('drive-collection.js', 'car-capture.js', 'medley.js', 'medley-screen.js', 'garage-screen.js') +
    '\n({ createGarageScreen, garagePalette, knownGaragePaint, garageSwipe, ownBodies })', context);
  Object.assign(find('replayCarType'), { value: 'supra' });
  Object.assign(find('replayCarKit'), { value: 'aero' });
  Object.assign(find('replayCarWing'), { value: 'own' });
  Object.assign(find('replayRealColor'), { checked: false });
  find('driveReplay').ontoggle = () => {};
  Object.assign(find('replayBackdrop'), { value: places[0], options: places.map(value => ({ value })) });
  Object.assign(find('replayFloor'), { value: floors[0], options: floors.map(value => ({ value })) });
  api.ownBodies.cards.push(...cards);
  const garage = api.createGarageScreen({
    find, viewer, clock, fullscreen, save: choice => saved.push({ ...choice }), makeMovie() {}, isExporting: () => false,
    source: () => ({ url: 'blob:drive', start: 0, engine: heardNow }), pauseOutput: () => calls.push(['output paused']),
    sheet, ...options,
  });
  const named = name => made.find(node => node.className.split(' ').includes(name));
  return { capture, api, garage, find, viewer, clock, fullscreen, acts, saved, paints, calls, named, made, studio, reader, sheet };
}

test('a paint is five shades of one color, and only known paints are restored', () => {
  const { api } = openGarage();
  assert.equal(api.garagePalette('auto'), null);
  assert.equal(api.garagePalette('original'), null);
  const red = api.garagePalette('red');
  assert.equal(red.length, 5);
  assert.equal(red[1], 'rgb(213, 36, 41)');
  // The lightest shade never leaves what a screen can show.
  assert.equal(api.garagePalette('white')[4], 'rgb(255, 255, 248)');
  for (const id of ['auto', 'white', 'purple', 'original']) assert.equal(api.knownGaragePaint(id), id);
  for (const id of ['pink', '', null, undefined, 'toString']) assert.equal(api.knownGaragePaint(id), null);
});

test('a swipe along the picture changes the car, also where the picture is shown on its side', () => {
  const { api } = openGarage();
  const from = { x: 200, y: 200 };
  assert.equal(api.garageSwipe(from, { x: 140, y: 205 }, false), 1);
  assert.equal(api.garageSwipe(from, { x: 260, y: 195 }, false), -1);
  // Too short, or more up and down than along, is not a swipe.
  assert.equal(api.garageSwipe(from, { x: 175, y: 200 }, false), 0);
  assert.equal(api.garageSwipe(from, { x: 150, y: 250 }, false), 0);
  // On its side the picture runs down the screen.
  assert.equal(api.garageSwipe(from, { x: 205, y: 140 }, true), 1);
  assert.equal(api.garageSwipe(from, { x: 195, y: 260 }, true), -1);
  assert.equal(api.garageSwipe(from, { x: 140, y: 205 }, true), 0);
});

test('the first visit chooses a car before the drive starts, and later visits start at once', async () => {
  const { garage, find, viewer, clock, fullscreen, acts, saved, calls, named, made, studio } = openGarage();
  const panel = find('driveReplay'), summary = panel.querySelector('summary');
  const pressed = { preventDefault() {} };
  assert.equal(garage.paintId, null);

  await summary.onclick(pressed);
  assert.deepEqual(calls[0], ['output paused']);
  // The garage opens in the page. Filling the window is asked for with a button of its own.
  assert.deepEqual([fullscreen.staying, fullscreen.open], [true, false]);
  assert.ok(named('gFull') === find('replayFull') && find('replayStage').children.includes(find('replayFull')));
  assert.equal(viewer.garage.choosing(), true);
  assert.equal(viewer.garage.entering(), false);
  assert.equal(named('garageSetup').hidden, false);
  // Nothing drives while the car is chosen.
  assert.deepEqual(acts, []);
  assert.equal(find('replayPlay').clicks, undefined);

  // A painted car is offered first, so nothing is read from the video and the drive can start at once.
  const cutout = named('useCutout'), start = named('startDrive');
  assert.deepEqual([cutout.attributes['aria-pressed'], start.disabled, calls.some(call => call[0] === 'real' && call[1])], ['false', false, false]);
  // The car as it was filmed is there to be asked for, and the drive waits for it to be read from the video.
  cutout.onclick();
  assert.deepEqual([cutout.attributes['aria-pressed'], start.disabled], ['true', true]);
  // Where the video cannot give it, a painted car takes its place again.
  viewer.garage.liveryChanged('failed');
  assert.deepEqual([cutout.attributes['aria-pressed'], start.disabled, named('cutoutNotice').hidden], ['false', false, false]);

  start.onclick();
  assert.equal(viewer.garage.choosing(), false);
  assert.equal(named('garageSetup').hidden, true);
  assert.equal(garage.paintId, 'auto');
  assert.deepEqual(saved.at(-1), { replayCarType: 'supra', replayCarKit: 'aero', replayCarWing: 'own', replayPaintId: 'auto', replayRealColor: false });
  // The drive starts on the sofa, with the whole of it in view.
  assert.deepEqual(acts, ['sofa']);
  assert.equal(find('replayPlay').clicks, 1);

  // The way back is out of the seat while riding, and out of the garage on foot.
  const back = named('gBack'), seat = named('gSeat');
  viewer.garage.viewChanged('onboard', 'walk');
  assert.equal(back.textContent, 'replayGetOut');
  assert.equal(seat.hidden, false);
  viewer.garage.viewChanged('watch', 'walk');
  assert.equal(back.textContent, 'garageExit');
  assert.equal(seat.hidden, true);
  back.onclick();
  assert.equal(acts.at(-1), 'back');

  // The readings of the drone are shown at first, and only in the air is there a button to put them away.
  const readings = named('gReadings');
  assert.equal(readings.hidden, true);
  viewer.garage.viewChanged('drone', 'walk');
  assert.equal(readings.hidden, false);
  assert.equal(readings.textContent, 'garageReadingsOn');
  readings.onclick();
  assert.deepEqual(calls.at(-1), ['readings', false]);
  assert.equal(readings.textContent, 'garageReadingsOff');
  readings.onclick();
  assert.deepEqual(calls.at(-1), ['readings', true]);
  viewer.garage.viewChanged('watch', 'walk');
  assert.equal(readings.hidden, true);
  // Over the bare road the readings are always there, and no button stands in the way of the view.
  viewer.garage.viewChanged('onboard', 'walk', false, true);
  assert.equal(readings.hidden, true);

  // The button to look at the car again shows only once the walker looked away from it.
  const focusCar = named('gFocusCar');
  assert.equal(focusCar.hidden, true);
  viewer.garage.trackingChanged(true);
  assert.equal(focusCar.hidden, false);

  // Making a movie is offered under the picture, and from the tray while that is open.
  const dock = find('replayDock'), saving = panel.querySelector('.replaySaving'), tray = made.find(node => node.className === 'gPage save');
  assert.equal(dock.children.at(-1), saving);
  // Recording on the map goes straight to the studio, which shows how the movie is going and the button to save it
  // until it is closed.
  const status = find('replaySaveStatus');
  named('gMap').onclick();
  made.find(node => node.dataset.place === 'save').onclick();
  assert.equal(made.find(node => node.className === 'gPage map').hidden, true);
  assert.deepEqual(calls.at(-1), ['studio']);
  assert.deepEqual(studio.done.children, [find('replaySave'), status]);
  // It is told where to ask for the sound of the garage, which changes while it is open.
  assert.equal(studio.given[4](), 'blob:tires');
  studio.close(false);
  assert.equal(saving.children.at(-1), status);

  // Leaving also gives the window back, when it was filled.
  fullscreen.enter();
  find('garageLeave').onclick();
  assert.deepEqual([fullscreen.staying, fullscreen.open], [false, false]);
  assert.equal(panel.open, false);
  assert.equal(clock.paused, true);

  await summary.onclick(pressed);
  assert.equal(viewer.garage.choosing(), false);
  assert.deepEqual(acts.slice(-1), ['sofa']);
  assert.equal(find('replayPlay').clicks, 2);
});

test('leaving while a car is being chosen puts back the car that was there', async () => {
  const { garage, find, viewer, calls, made } = openGarage();
  await find('driveReplay').querySelector('summary').onclick({ preventDefault() {} });
  const model = made.find(node => node.id === 'garageModel');
  model.value = 'yaris';
  model.onchange();
  assert.deepEqual(calls.filter(([name]) => name === 'type').at(-1), ['type', 'yaris']);
  viewer.garage.leave();
  assert.equal(viewer.garage.choosing(), false);
  assert.deepEqual(calls.filter(([name]) => name === 'type').at(-1), ['type', 'supra']);
  assert.equal(garage.paintId, null);
});

test('a car is chosen with its aero or without it, and leaving puts back what was there', async () => {
  const { find, viewer, saved, made, named } = openGarage();
  const kits = () => named('carKits').children.map(node => node.attributes['aria-pressed']);
  const choose = kit => made.find(node => node.dataset.kit === kit && node.type === 'button').onclick();
  const enter = () => find('driveReplay').querySelector('summary').onclick({ preventDefault() {} });
  await enter();
  assert.deepEqual(kits(), ['true', 'false']);
  choose('stock');
  assert.deepEqual(kits(), ['false', 'true']);
  assert.equal(find('replayCarKit').value, 'stock');
  viewer.garage.leave();
  assert.equal(find('replayCarKit').value, 'aero');

  await enter();
  viewer.garage.liveryChanged('failed');
  choose('stock');
  named('startDrive').onclick();
  assert.equal(saved.at(-1).replayCarKit, 'stock');
});

test('a wing is chosen among those that fit the car, and leaving puts back what was there', async () => {
  const { find, viewer, saved, made, named } = openGarage();
  const wings = () => named('carWings').children, chosen = () => wings().filter(node => node.attributes['aria-pressed'] === 'true').map(node => node.dataset.wing);
  const choose = wing => wings().find(node => node.dataset.wing === wing).onclick();
  const enter = () => find('driveReplay').querySelector('summary').onclick({ preventDefault() {} });
  const drive = type => { const model = made.find(node => node.id === 'garageModel'); model.value = type; model.onchange(); };
  await enter();
  assert.deepEqual(chosen(), ['own']);
  choose('duck');
  assert.deepEqual(chosen(), ['duck']);
  assert.equal(find('replayCarWing').value, 'duck');
  // A car that it does not fit has its own, and the next one has it again.
  drive('yaris');
  assert.deepEqual(chosen(), ['own']);
  assert.deepEqual(wings().filter(node => !node.hidden).map(node => node.dataset.wing), ['own', 'none']);
  drive('supra');
  assert.deepEqual(chosen(), ['duck']);
  viewer.garage.leave();
  assert.equal(find('replayCarWing').value, 'own');

  await enter();
  viewer.garage.liveryChanged('failed');
  choose('none');
  named('startDrive').onclick();
  assert.equal(saved.at(-1).replayCarWing, 'none');
});

test('photos of a car are taken to the outline with the wing it has on, and bring that wing back', async () => {
  const { api, capture, find, made, named } = openGarage();
  await find('driveReplay').querySelector('summary').onclick({ preventDefault() {} });
  const wing = name => named('carWings').children.find(node => node.dataset.wing === name);
  wing('hoop').onclick();
  await named('makeOwn').onclick();
  assert.equal(capture.asked.at(-1).carWing, 'hoop');
  // One that was kept before there was a choice of wings has the car's own.
  for (const [carWing, worn] of [['flat', 'flat'], [undefined, 'own']]) {
    const id = await api.ownBodies.save({ name: '', carType: 'supra', carKit: 'aero', carWing, color: [180, 30, 40], photo: '', views: {} });
    find('shiftOwn').children[0].children.find(child => child.dataset.paint === id).onclick();
    assert.equal(find('replayCarWing').value, worn);
  }
});

test('an edit brings its paint back, and the video\'s own picture is one of the paints', () => {
  const { garage, paints, saved, calls } = openGarage();
  garage.restorePaint('blue');
  assert.equal(garage.paintId, 'blue');
  assert.equal(paints.at(-1).length, 5);
  garage.restorePaint('pink');
  assert.equal(garage.paintId, null);
  assert.equal(paints.at(-1), null);

  garage.changeOriginal(true);
  assert.equal(garage.paintId, 'original');
  assert.deepEqual(calls.at(-1), ['real', true]);
  assert.equal(saved.at(-1).replayPaintId, 'original');
  garage.changeOriginal(false);
  assert.equal(garage.paintId, 'auto');
  assert.deepEqual(calls.at(-1), ['real', false]);
});

test('how to walk is told to someone on foot, and the time bar lies under the picture until the window is filled', async () => {
  const { find, viewer, fullscreen, named, made } = openGarage();
  await find('driveReplay').querySelector('summary').onclick({ preventDefault() {} });
  named('startDrive').onclick();
  const tip = named('gTip');
  // The visit starts on the sofa, where there is nothing to walk with. The tip comes when the person stands up.
  viewer.garage.viewChanged('watch', 'sofa');
  assert.equal(tip.hidden, true);
  viewer.garage.viewChanged('watch', 'walk');
  assert.equal(tip.hidden, false);
  // Still on foot, the tip stays. On the sofa, at the monitor, in the air or in a car there is nothing to walk with.
  viewer.garage.viewChanged('watch', 'walk');
  assert.equal(tip.hidden, false);
  for (const [view, spot] of [['watch', 'sofa'], ['watch', 'broadcast'], ['drone', 'walk'], ['orbit', 'walk'], ['onboard', 'walk']]) {
    tip.hidden = false;
    viewer.garage.viewChanged(view, spot);
    assert.equal(tip.hidden, true, `${view} ${spot}`);
  }

  // The time bar and the speeds are one box. In the page it is under the picture, and in the filled window in its tray.
  const time = named('gClock'), tray = made.find(node => node.className === 'gPage time');
  // These stand-ins keep everything that was ever put in them, so each move shows as one more time the box was put there.
  const put = into => into.children.filter(node => node === time).length;
  const under = find('garageClock');
  assert.deepEqual([put(under), put(tray)], [1, 1]);
  fullscreen.enter();
  fullscreen.changed(true);
  assert.deepEqual([put(under), put(tray)], [1, 2]);
  fullscreen.leave();
  fullscreen.changed(false);
  assert.deepEqual([put(under), put(tray)], [2, 2]);
  // Filling the window is asked for from above the picture, with the button that is over the picture afterwards.
  find('garageFull').onclick();
  assert.equal(find('replayFull').clicks, 1);
});

test('a racing livery is a paint that names what goes over it, in the garage and in the 3D effect alike', () => {
  const { api, garage, find } = openGarage();
  for (const id of ['mrdBlade', 'mrdStripe']) {
    assert.equal(api.knownGaragePaint(id), id);
    assert.equal(api.garagePalette(id).length, 5);
    assert.equal(api.garagePalette(id).racing, id);
    find('shiftPaints').children.find(child => child.dataset.paint === id).onclick();
    assert.equal(garage.shiftPaintSettings().paint.racing, id);
    assert.equal(garage.shiftPaintSettings().plain, true);
  }
  assert.equal(api.garagePalette('red').racing, undefined);
});

test('a car of one\'s own is chosen like a paint, brings its shape, and leaves the automatic paint when it is taken down', async () => {
  const { api, garage, find, viewer, named, calls, paints, saved } = openGarage();
  viewer.garage.liveryChanged?.('failed');
  const id = await api.ownBodies.save({ name: 'ミツバ号', carType: 'silvia', carKit: 'stock', color: [180, 30, 40], photo: '', views: {} });
  assert.equal(api.knownGaragePaint(id), id);
  assert.equal(api.garagePalette(id).racing, id);
  // In the 3D effect it is one of the paints, and the car takes the shape it was made for.
  find('shiftOwn').children[0].children.find(child => child.dataset.paint === id).onclick();
  assert.equal(garage.shiftPaintSettings().paint.racing, id);
  assert.equal(find('shiftPaintName').textContent, 'ミツバ号');
  assert.deepEqual(calls.filter(([what]) => what === 'type' || what === 'kit').slice(-2), [['type', 'silvia'], ['kit', 'stock']]);
  // An edit remembers it, also before the kept cars are read.
  garage.restorePaint(id);
  assert.equal(garage.paintId, id);
  assert.equal(paints.at(-1).racing, id);
  await garage.readyPaints();
  await api.ownBodies.load();
  await api.ownBodies.remove(id);
  assert.deepEqual([garage.paintId, garage.shiftPaint, paints.at(-1)], ['auto', 'original', null]);
  assert.equal(api.knownGaragePaint(id), null);
  assert.ok(named('makeOwn'));
  assert.equal(saved.length, 0);
});

test('the 3D effect paints its car as filmed until a paint is chosen, apart from the paint of the garage', () => {
  const { garage, find, paints } = openGarage();
  const row = find('shiftPaints'), swatch = name => row.children.find(child => child.dataset.paint === name);
  assert.equal(garage.shiftPaint, 'original');
  assert.equal(Object.keys(garage.shiftPaintSettings()).length, 0);
  assert.equal(swatch('original').attributes['aria-pressed'], 'true');
  const before = paints.length;
  swatch('red').onclick();
  assert.equal(garage.shiftPaint, 'red');
  const chosen = garage.shiftPaintSettings();
  assert.equal(chosen.plain, true);
  assert.equal(chosen.paint[1], 'rgb(213, 36, 41)');
  // The color like the video's own is the course's: no paint is given, and the filmed picture is left off.
  swatch('auto').onclick();
  assert.equal(garage.shiftPaintSettings().paint, null);
  assert.equal(garage.shiftPaintSettings().plain, true);
  assert.equal(garage.paintId, null);
  assert.equal(paints.length, before);
  // An edit saved before there was a choice, or with a paint not known here, is made with the filmed car.
  garage.setShiftPaint(undefined);
  assert.equal(garage.shiftPaint, 'original');
  garage.setShiftPaint('pink');
  assert.equal(garage.shiftPaint, 'original');
});

test('the laptop opens the analysis over the garage, which is not painted under it', () => {
  const { viewer, reader, calls, garage } = openGarage();
  assert.equal(viewer.garage.reading(), false);
  viewer.garage.openAnalysis();
  assert.equal(calls.filter(([name]) => name === 'analysis').length, 1);
  assert.equal(viewer.garage.reading(), true);
  // Closed, the garage is painted again at once.
  reader.close();
  assert.equal(viewer.garage.reading(), false);
  assert.ok(calls.some(([name]) => name === 'sync'));
  assert.ok(garage);
});

test('the photos on the wall keep the drive shown, lead into a kept one, and come down only when asked twice', async () => {
  const kept = [{ id: 'a', photo: 'data:image/a', saved: 0, duration: 65.4, peak: 75.7 }], opened = [], removed = [];
  let shown = null, left = 0, stuck = true;
  const { garage, viewer, named, acts } = openGarage({
    album: {
      available: true, cards: () => kept, shown: () => shown, keepable: () => true,
      keep: async () => { kept.unshift({ id: 'b', photo: 'data:image/b', saved: 1, duration: 12, peak: 40 }); return shown = 'b'; },
      open: id => opened.push(id),
      remove: async id => { if (stuck) throw new Error('The store is busy'); removed.push(id); kept.splice(kept.findIndex(card => card.id === id), 1); },
    },
    left: () => left++,
  });
  // The wall is one of the places on the map, and is walked up to like the others.
  const place = named('garageGrid').children.find(button => button.dataset.place === 'photos');
  place.onclick();
  assert.deepEqual(acts, ['photos']);

  viewer.garage.openAlbum();
  const keep = named('keepDrive'), cards = named('driveCards'), page = named('album');
  assert.equal(page.hidden, false);
  assert.deepEqual([keep.hidden, keep.disabled, keep.textContent], [false, false, 'garageKeep']);
  assert.equal(cards.children.length, 1);
  const [open] = cards.children[0].children;
  assert.equal(open.children[0].src, 'data:image/a');
  assert.match(open.children[1].textContent, /1:05 {3}76°$/);
  open.onclick();
  assert.deepEqual(opened, ['a']);
  // Stepping through a photo closes the tray it was chosen in.
  assert.equal(page.hidden, true);

  viewer.garage.openAlbum();
  await keep.onclick();
  assert.equal(cards.children.length, 2);
  assert.deepEqual([keep.disabled, keep.textContent], [true, 'garageKept']);
  // The photo of the drive in this garage is marked, and leads nowhere.
  assert.equal(cards.children[0].attributes['aria-current'], 'true');
  assert.equal(cards.children[0].children[0].disabled, true);
  assert.equal(cards.children[1].attributes['aria-current'], undefined);

  const drop = cards.children[0].children[1];
  await drop.onclick();
  assert.deepEqual([removed, drop.textContent], [[], 'garageDropSure']);
  // A photo that cannot be taken down stays on the wall, and can be asked for again.
  const warn = console.warn;
  console.warn = () => {};
  try {
    await drop.onclick();
  } finally {
    console.warn = warn;
  }
  assert.deepEqual([removed, cards.children.length], [[], 2]);
  const again = cards.children[0].children[1];
  assert.notEqual(again.disabled, true);
  stuck = false;
  // Asked twice, as the first time.
  await again.onclick();
  assert.deepEqual([removed, again.textContent], [[], 'garageDropSure']);
  await again.onclick();
  assert.deepEqual(removed, ['b']);
  assert.equal(cards.children.length, 1);

  garage.leave();
  assert.equal(left, 1);
});

test('a broken photo on the wall fetches nothing, holds up no other, and can be taken down', async () => {
  const good = { id: 'good', photo: 'data:image/jpeg;base64,AA', saved: 86400000, duration: 65.4, peak: 75.7 };
  const kept = [{ ...good, id: 'far', photo: 'https://example.com/seen.png' }, { ...good, id: 'when', saved: 'yesterday' }, { ...good, id: 'big', saved: 5n },
    { ...good, id: 'never', saved: 1e300, duration: 'long', peak: {} }, { id: 'bare' }, { ...good, id: 7, photo: { toString: 1 } }, good], removed = [];
  const { viewer, named } = openGarage({ album: { available: true, cards: () => kept, shown: () => null, keepable: () => false, open() {},
    remove: async id => { removed.push(id); kept.splice(kept.findIndex(card => card.id === id), 1); } } });
  viewer.garage.openAlbum();
  const cards = named('driveCards'), shown = () => cards.children.map(({ children: [{ children: [photo, words] }] }) => [photo.src, words.textContent]);
  const day = new Intl.DateTimeFormat('en', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(good.saved)), { photo } = good;
  assert.deepEqual(shown(), [['', `${day}   1:05   76°`], [photo, '1:05   76°'], [photo, '1:05   76°'], [photo, '0:00'], ['', '0:00'], ['', `${day}   1:05   76°`], [photo, `${day}   1:05   76°`]]);
  for (const id of ['far', 'when', 'big', 'never', 'bare', 7]) {
    const [, drop] = cards.children[0].children;
    await drop.onclick();
    await drop.onclick();
    assert.equal(removed.at(-1), id);
  }
  assert.deepEqual(shown(), [[photo, `${day}   1:05   76°`]]);
});

test('a kept car with a broken card stays among the others, and can be let go of', async () => {
  const good = { version: 1, saved: 5, name: 'ミツバ号', carType: 'silvia', carKit: 'stock', carWing: 'own', color: [180, 30, 40], photo: 'data:image/png;base64,AA' };
  let all = [{ ...good, id: 'own-good-1' }, { ...good, id: 'own-far-1', saved: 4, photo: 'https://example.com/seen.png', color: 'red', name: { toString: 1, valueOf: 1 } },
    { ...good, id: 5, saved: 3 }];
  const store = { getAll: () => ({ result: structuredClone(all) }), get: () => ({}), delete(id) { all = all.filter(card => card.id !== id); } };
  const { api, named, made } = openGarage({ indexedDB: { open() {
    const request = { result: { transaction() {
      const transaction = { objectStore: () => store };
      setTimeout(() => transaction.oncomplete());
      return transaction;
    } } };
    setTimeout(() => request.onsuccess());
    return request;
  } } });
  await api.ownBodies.load();
  const row = made.find(node => node.className === 'ownBodies' && node.children.length), [first, far, odd] = row.children;
  assert.deepEqual([first, odd].map(({ children: [photo, name] }) => [photo.src, name.textContent]), [[good.photo, 'ミツバ号'], [good.photo, 'ミツバ号']]);
  assert.deepEqual(far.children.map(node => node.textContent), ['ownBody']);
  assert.equal(api.garagePalette('own-far-1'), null);
  assert.equal(api.garagePalette('own-good-1').racing, 'own-good-1');
  const tools = named('ownTools').children, [, mend, drop] = tools;
  for (const [body, id, mended, name] of [[far, 'own-far-1', false, 'ownBody'], [odd, 5, true, 'ミツバ号']]) {
    body.onclick();
    assert.deepEqual([mend.hidden, drop.hidden, named('paintName').textContent], [mended, false, name]);
    await drop.onclick();
    await drop.onclick();
    assert.equal(api.ownBodies.card(id), null);
  }
  assert.deepEqual(all.map(({ id }) => id), ['own-good-1']);
});

test('the map tells the places apart by what they are for, and marks the one the person is at', () => {
  const { viewer, named } = openGarage();
  // Each kind is named before its places: where to watch from, which car to ride in, and what there is to do.
  const laid = named('garageGrid').children.map(part => part.dataset.place ?? part.textContent);
  assert.deepEqual(laid, ['garageMapWatch', 'walk', 'sofa', 'monitor', 'drone', 'garageMapRide', 'ride', 'tandem',
    'garageMapDo', 'bench', 'laptop', 'save']);
  const marked = () => named('garageGrid').children.filter(part => part.attributes['aria-pressed'] === 'true').map(part => part.dataset.place);
  for (const [view, spot, chasing, place] of [['watch', 'sofa', false, 'sofa'], ['watch', 'walk', false, 'walk'], ['watch', 'broadcast', false, 'monitor'],
    ['drone', 'walk', false, 'drone'], ['onboard', 'walk', false, 'ride'], ['onboard', 'walk', true, 'tandem']]) {
    viewer.garage.viewChanged(view, spot, chasing);
    assert.deepEqual(marked(), [place], `${view} ${spot}`);
  }
});

test('the pit, the laptop and the wall of photos are left for where the person was before', () => {
  const { viewer, named, acts, reader } = openGarage({
    album: { available: true, cards: () => [], shown: () => null, keepable: () => false } });
  viewer.garage.openBench();
  assert.equal(viewer.garage.choosing(), true);
  assert.deepEqual(acts, []);
  named('startDrive').onclick();
  assert.deepEqual(acts.splice(0), ['return']);
  viewer.garage.openAnalysis();
  reader.close();
  assert.deepEqual(acts.splice(0), ['return']);
  viewer.garage.openAlbum();
  named('garageClose').onclick();
  assert.deepEqual(acts.splice(0), ['return']);
  // Another tray is closed with nowhere to go back to.
  named('gMap').onclick();
  named('garageClose').onclick();
  assert.deepEqual(acts, []);
});

test('the pit lays what is set on two sheets under tabs, with the way back under both, and the first choice of a car has one sheet', async () => {
  const { viewer, named, made } = openGarage();
  const tabs = named('pitTabs'), tab = name => made.find(node => node.id === `pitTab_${name}`), sheet = name => made.find(node => node.id === `pitPanel_${name}`);
  const state = () => ({ tabs: !tabs.hidden, chosen: ['body', 'drive'].filter(name => tab(name).attributes['aria-selected'] === 'true'),
    shown: ['body', 'drive'].filter(name => !sheet(name).hidden), reached: ['body', 'drive'].filter(name => tab(name).tabIndex === 0) });
  viewer.garage.openBench();
  assert.deepEqual(state(), { tabs: true, chosen: ['body'], shown: ['body'], reached: ['body'] });
  assert.deepEqual([tabs.attributes.role, tab('drive').attributes.role, tab('drive').attributes['aria-controls'], sheet('drive').attributes.role, sheet('drive').attributes['aria-labelledby']],
    ['tablist', 'tab', 'pitPanel_drive', 'tabpanel', 'pitTab_drive']);
  tab('drive').onclick();
  assert.deepEqual(state(), { tabs: true, chosen: ['drive'], shown: ['drive'], reached: ['drive'] });
  // The arrows go round the tabs, and take the focus with them.
  let focused = 0, held = 0;
  tab('body').focus = () => focused++;
  tab('drive').onkeydown({ key: 'ArrowRight', preventDefault() { held++; } });
  assert.deepEqual([state().chosen, focused, held], [['body'], 1, 1]);
  tab('body').onkeydown({ key: 'End', preventDefault() {} });
  assert.deepEqual(state().chosen, ['drive']);
  tab('drive').onkeydown({ key: 'a', preventDefault() { held++; } });
  assert.deepEqual([state().chosen, held], [['drive'], 1]);
  // The way back to the drive is on neither sheet but under them, so it is there whichever is shown. It closes the pit.
  const start = named('startDrive'), form = named('carForm');
  assert.equal(form.children.at(-1), start);
  assert.equal([sheet('body'), sheet('drive'), named('pitHead')].some(part => part.children.includes(start)), false);
  assert.deepEqual([start.textContent, start.disabled], ['garagePitDone', false]);
  start.onclick();
  assert.deepEqual([named('garageSetup').hidden, viewer.garage.choosing()], [true, false]);
  // The next visit to the mat starts on the first sheet again.
  viewer.garage.openBench();
  assert.deepEqual(state(), { tabs: true, chosen: ['body'], shown: ['body'], reached: ['body'] });
  tab('drive').onclick();
  viewer.garage.leave();

  // Before the first drive there is the car to choose and nothing else: no tabs, and the one sheet as a plain part of the form.
  const fresh = openGarage(), freshTabs = fresh.named('pitTabs'), freshSheet = name => fresh.made.find(node => node.id === `pitPanel_${name}`);
  fresh.viewer.garage.openBench();
  fresh.made.find(node => node.id === 'pitTab_drive').onclick();
  fresh.viewer.garage.leave();
  assert.equal(fresh.garage.paintId, null);
  await fresh.find('driveReplay').querySelector('summary').onclick({ preventDefault() {} });
  assert.equal(fresh.named('garageSetup').dataset.pit, 'false');
  assert.deepEqual([freshTabs.hidden, freshSheet('body').hidden, freshSheet('drive').hidden], [true, false, true]);
  assert.deepEqual([freshSheet('body').attributes.role, freshSheet('body').attributes['aria-labelledby']], [undefined, undefined]);
  assert.equal(fresh.named('startDrive').textContent, 'garageStart');
});

test('the parts of the page that are set in the pit are the page\'s own, each on its sheet, and the mat over the picture', () => {
  let drawn = 0;
  const { find, viewer, named, made } = openGarage({ places: ['loft', 'wood'] });
  viewer.previewCar = () => { drawn++; };
  const body = made.find(node => node.id === 'pitPanel_body'), drive = made.find(node => node.id === 'pitPanel_drive');
  // What listens to them and reads them finds them by their names, so they are moved and never copied.
  assert.equal(body.children.at(-1), find('replayCarSize'));
  assert.deepEqual(drive.children, [find('replayEngine'), find('replayEngineStatus'), named('pitToggles')]);
  assert.deepEqual(named('pitToggles').children, ['replayTires', 'replayCarLights', 'replayCarPods', 'replayRallySmoke', 'replayChaseCar'].map(find));
  assert.ok(named('carDisplay').children.includes(find('replayPitMat')));
  assert.ok(find('replayPitMat').classList.names.has('pitMat'));
  // The surroundings are not set in the pit: they are on the map.
  const inPit = part => part === find('replayBackdrop') || part.children.some(inPit);
  assert.equal(inPit(named('garageSetup')), false);
  // The car on the mat follows its size and its mat as they are changed, while the pit is open.
  find('replayCarSize').listeners.input();
  find('replayPitMat').listeners.change();
  assert.equal(drawn, 0);
  viewer.garage.openBench();
  const before = drawn;
  find('replayCarSize').listeners.input();
  assert.equal(drawn, before + 1);
  find('replayPitMat').listeners.change();
  assert.equal(drawn, before + 2);
  // And so it does its headlamps, also where it does not turn.
  find('replayCarPods').listeners.change();
  assert.equal(drawn, before + 3);
});

test('the floor is chosen on the map as well, where the place is a garage', () => {
  const { find, named, made } = openGarage({ places: ['loft', 'wood', 'dirt'], floors: ['video', 'track'] });
  const floor = find('replayFloor'), asked = [];
  floor.onchange = event => asked.push(event.target.value);
  const laid = named('garageGrid').children.map(part => part.dataset.place ?? part.dataset.scene ?? part.dataset.floor ?? part.textContent);
  assert.deepEqual(laid.slice(-7), ['replayBackdrop', 'loft', 'wood', 'dirt', 'replayFloor', 'video', 'track']);
  const choice = name => made.find(node => node.dataset.floor === name), marked = () => ['video', 'track'].map(name => choice(name).attributes['aria-pressed']);
  named('gMap').onclick();
  assert.deepEqual([marked(), choice('track').disabled], [['true', 'false'], false]);
  choice('track').onclick();
  assert.deepEqual([floor.value, asked, marked(), named('map').hidden], ['track', ['track'], ['false', 'true'], false]);
  made.find(node => node.dataset.scene === 'dirt').onclick();
  assert.deepEqual([choice('video').disabled, choice('track').disabled, floor.value], [true, true, 'track']);
  made.find(node => node.dataset.scene === 'wood').onclick();
  assert.deepEqual([choice('track').disabled, marked()], [false, ['false', 'true']]);
});

test('the surroundings are chosen on the map, which stays open, and the page shows and keeps the choice as it did', () => {
  const { find, viewer, named, made, acts, saved } = openGarage({ places: ['loft', 'wood', 'dirt'] });
  const backdrop = find('replayBackdrop'), asked = [];
  // As the page does it: the place is shown, and the choice is kept with the edit.
  backdrop.onchange = event => { asked.push(event.target); saved.push({ replayBackdrop: event.target.value }); };
  // They are a kind of their own after the places and the things to do.
  const laid = named('garageGrid').children.map(part => part.dataset.place ?? part.dataset.scene ?? part.textContent);
  assert.deepEqual(laid.slice(-6), ['laptop', 'save', 'replayBackdrop', 'loft', 'wood', 'dirt']);
  const scene = name => made.find(node => node.dataset.scene === name);
  const marked = () => ['loft', 'wood', 'dirt'].filter(name => scene(name).attributes['aria-pressed'] === 'true');
  assert.equal(scene('wood').textContent, 'garageScene_wood');
  named('gMap').onclick();
  assert.deepEqual(marked(), ['loft']);
  scene('wood').onclick();
  assert.deepEqual([backdrop.value, asked, saved], ['wood', [backdrop], [{ replayBackdrop: 'wood' }]]);
  assert.deepEqual(marked(), ['wood']);
  // Nobody is sent anywhere, and the map is still there to choose the next from.
  assert.deepEqual([named('map').hidden, named('garageTray').hidden, acts], [false, false, []]);
  scene('dirt').onclick();
  assert.deepEqual([backdrop.value, saved.at(-1), marked()], ['dirt', { replayBackdrop: 'dirt' }, ['dirt']]);
  // A choice made elsewhere, as in the studio, is the one marked the next time the map is opened.
  named('garageClose').onclick();
  backdrop.value = 'loft';
  named('gMap').onclick();
  assert.deepEqual(marked(), ['loft']);
  // Where the page offers no choice of surroundings, the map offers none either.
  named('garageClose').onclick();
  backdrop.disabled = true;
  named('gMap').onclick();
  assert.deepEqual(['loft', 'wood', 'dirt'].map(name => scene(name).disabled), [true, true, true]);
  scene('wood').onclick();
  assert.deepEqual([backdrop.value, saved.length], ['loft', 2]);
  // The places still close the map as they did.
  made.find(node => node.dataset.place === 'sofa').onclick();
  assert.deepEqual([named('map').hidden, acts], [true, ['sofa']]);
});

test('the map links to the page that tells how the garage is used, which opens apart from the garage', () => {
  const { made } = openGarage();
  const guide = made.find(node => node.className === 'garageGuide');
  assert.deepEqual([guide.href, guide.target, guide.dataset.i18n], ['garage-help.html', '_blank', 'garageGuide']);
});

test('a garage with nowhere to keep drives has no wall of photos to go to', () => {
  const { viewer, named } = openGarage();
  assert.equal(named('garageGrid').children.some(button => button.dataset.place === 'photos'), false);
  // With the map open, asking for the photos changes nothing.
  named('gMap').onclick();
  viewer.garage.openAlbum();
  assert.equal(named('album').hidden, true);
  assert.equal(named('map').hidden, false);
});

test('the 3D effect shows its car on the mat as it is chosen, in gray until the colors of the video are read', () => {
  const drawn = [], { garage, find, viewer } = openGarage();
  viewer.previewCar = (canvas, palette, _turn, size, plain) => { drawn.push({ canvas, palette, size, plain }); return true; };
  find('visualMode').value = 'auto';
  find('shiftSize').value = '100';
  garage.setShiftPaint('red');
  assert.equal(drawn.length, 0);
  find('visualMode').value = 'shift';
  garage.syncCarTabs();
  assert.equal(drawn.at(-1).canvas, find('shiftPreviewCar'));
  assert.equal(drawn.at(-1).palette[1], 'rgb(213, 36, 41)');
  assert.equal(drawn.at(-1).plain, true);
  assert.deepEqual([find('shiftPreview').hidden, find('shiftPreviewNote').hidden], [false, true]);
  for (const id of ['original', 'auto']) {
    garage.setShiftPaint(id);
    assert.equal(drawn.at(-1).palette, undefined);
    assert.equal(find('shiftPreviewNote').hidden, false);
  }
  find('shiftSize').value = '120';
  find('shiftSize').listeners.input();
  assert.equal(drawn.at(-1).size, 1.2);
  // Without anything to draw it with, there is no empty stand.
  viewer.previewCar = () => false;
  garage.syncCarTabs();
  assert.equal(find('shiftPreview').hidden, true);
});

test('the 3D effect shows the filmed colors before a movie is made, first of the chosen frame and then of the drive', () => {
  const drawn = [], paint = ['a', 'b', 'c', 'd', 'e'], glimpse = { paint, picture: { from: 'frame' }, read: null };
  const { garage, find, viewer } = openGarage({ filmedCar: model => { assert.equal(model, 'the model'); return glimpse; } });
  viewer.shownModel = 'the model';
  viewer.previewCar = (_canvas, palette, _turn, _size, _plain, picture) => { drawn.push({ palette, picture }); return true; };
  find('visualMode').value = 'shift';
  find('shiftSize').value = '100';
  garage.setShiftPaint('original');
  assert.deepEqual(drawn.at(-1), { palette: paint, picture: { from: 'frame' } });
  assert.equal(find('shiftPreviewNote').hidden, false);
  // Its main color alone is the very one of the movie, so nothing is to be told about it.
  garage.setShiftPaint('auto');
  assert.deepEqual(drawn.at(-1), { palette: paint, picture: null });
  assert.equal(find('shiftPreviewNote').hidden, true);
  Object.assign(glimpse, { picture: { from: 'drive' }, read: true });
  garage.setShiftPaint('original');
  assert.deepEqual(drawn.at(-1).picture, { from: 'drive' });
  assert.equal(find('shiftPreviewNote').hidden, true);
  // A color of the garage is no business of the filmed car.
  garage.setShiftPaint('red');
  assert.equal(drawn.at(-1).picture, null);
});

test('the car that drives changes with the same car on the stand, and no other does', () => {
  const { garage, viewer, find, calls } = openGarage();
  garage.restorePaint('own-a-1');
  find('replayCarType').value = 'supra';
  viewer.garage.carRefitted({ id: 'own-b-1', carType: 'supra', carKit: 'stock', carWing: 'duck' });
  viewer.garage.carRefitted({ id: 'own-a-1', carType: 'silvia', carKit: 'stock', carWing: 'duck' });
  assert.deepEqual([find('replayCarKit').value, find('replayCarWing').value], ['aero', 'own']);
  viewer.garage.carRefitted({ id: 'own-a-1', carType: 'supra', carKit: 'stock', carWing: 'duck' });
  assert.deepEqual([find('replayCarKit').value, find('replayCarWing').value], ['stock', 'duck']);
});

test('a car that is chosen is told to its lamps, and one that is put back has them as they were', () => {
  const { garage, viewer, find, made } = openGarage({ cards: [{ id: 'own-b-1', name: 'two', carType: 'silvia', carKit: 'stock', photo: '' }] }), worn = [];
  viewer.wearLamps = id => worn.push(id);
  viewer.keepLamps = () => () => worn.push('back');
  // What a saved drive holds is no choice.
  garage.restorePaint('own-a-1');
  assert.deepEqual(worn, []);
  viewer.garage.openBench();
  assert.equal(worn.pop(), 'own-a-1');
  garage.leave();
  assert.equal(worn.pop(), 'back');
  viewer.garage.openBench();
  made.find(node => node.dataset.paint === 'red').onclick();
  assert.equal(worn.at(-1), 'red');
  // The effect has its own row of colors.
  find('shiftPaints').children.find(child => child.dataset.paint === 'auto').onclick();
  assert.equal(worn.at(-1), 'auto');
  // So have the cars of photos there, once the car has the shape they were made for.
  viewer.setCarType = type => worn.push(type);
  find('shiftOwn').children.flatMap(node => [node, ...node.children]).find(node => node.dataset?.paint === 'own-b-1').onclick();
  assert.deepEqual(worn.slice(-2), ['silvia', 'own-b-1']);
});

test('a movie waits for the stand in the garage, and is made without its cars where they cannot be set', async () => {
  const { garage, viewer } = openGarage();
  let set, ready = false;
  viewer.displayReady = () => new Promise(resolve => { set = resolve; });
  const waiting = garage.readyPaints().then(() => { ready = true; });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(ready, false);
  set();
  await waiting;
  viewer.displayReady = () => Promise.reject(new Error('no room'));
  await garage.readyPaints();
});

test('the driver\'s seat of a car that folds its lamps away has a button for them, and the pit a choice', () => {
  const { find, viewer, named, saved } = openGarage(), button = named('gPods'), asked = [];
  viewer.foldLamps = (up, driven) => { asked.push([up, driven]); viewer.garage.foldingChanged({ raised: up }); };
  assert.equal(button.hidden, true);
  viewer.garage.foldingChanged({ raised: false });
  assert.deepEqual([button.hidden, button.textContent], [false, 'garagePodsUp']);
  button.onclick();
  assert.deepEqual([asked.at(-1), button.textContent, saved.at(-1)], [[true, true], 'garagePodsDown', { replayCarPods: true }]);
  button.onclick();
  assert.deepEqual([asked.at(-1), button.textContent, saved.at(-1)], [[false, true], 'garagePodsUp', { replayCarPods: false }]);
  // In any other car it is for the light itself.
  viewer.switchLights = on => { asked.push(on); viewer.garage.foldingChanged({ lit: on }); };
  viewer.garage.foldingChanged({ lit: true });
  for (const [on, label] of [[false, 'garageLightsOn'], [true, 'garageLightsOff']]) {
    button.onclick();
    assert.deepEqual([asked.at(-1), button.textContent, saved.at(-1)], [on, label, { replayCarLights: on }]);
  }
  viewer.garage.foldingChanged({ raised: true });
  assert.equal(button.textContent, 'garagePodsDown');
  viewer.garage.foldingChanged(null);
  assert.equal(button.hidden, true);
  const model = find('replayCarType');
  for (const [type, hidden] of [['supra', true], ['fd3s', false]]) {
    model.value = type;
    viewer.garage.openBench();
    assert.equal(find('replayCarPods').hidden, hidden, type);
    viewer.garage.leave?.();
    named('startDrive').onclick();
  }
  // So it does about a car that was photographed with them up.
  viewer.standsUp = (paint, shape) => Boolean(shape.pods);
  viewer.garage.openBench();
  assert.equal(find('replayCarPods').hidden, false);
});

// A garage with drives on its wall that are played as a medley, and a page that only notes what it is asked for.
function openMedleyGarage({ rides = ['new', 'old'], broken = [], free = true, random = () => 0, ...options } = {}) {
  const asked = [], timers = new Set(), heard = {};
  let it;
  const album = { available: true, cards: () => rides.map((id, i) => ({ id, duration: 65, saved: Date.UTC(2026, 0, 9 - i), photo: '' })), shown: () => null, keepable: () => false, keep() {}, open() {}, remove() {},
    tour: { free: () => free, open: inGarage => asked.push(['open', Boolean(inGarage)]), close: () => asked.push(['close', it.fullscreen.open]),
      async show(id) { asked.push(['show', id]); it.clock.currentTime = 0; it.find('driveReplay').open = false; return !broken.includes(id); } } };
  it = openGarage({ album, medleySetup: { random, later(run) { timers.add(run); return () => timers.delete(run); } },
    listen: (type, listener) => { heard[type] = listener; }, ...options });
  const settled = async () => { for (let i = 0; i < 20; i++) await null; };
  const places = [];
  it.viewer.settle = place => places.push(place);
  // When the film cuts, and how often that was asked for.
  const film = { cuts: [], asked: 0 };
  it.viewer.filmCuts = () => { film.asked++; return film.cuts; };
  Object.assign(it.clock, { loop: true, currentTime: 0, duration: 10, volume: 1, async play() { this.paused = false; } });
  it.fullscreen.leave = function leave() { if (!this.open) return; this.open = false; this.changed(false); };
  let entered = 0;
  it.fullscreen.enter = function enter() { entered++; this.open = true; this.changed(true); };
  // All that waits for a time has it pass.
  const pass = async () => { for (const run of [...timers]) { timers.delete(run); run(); } await settled(); };
  return { ...it, asked, heard, settled, places, film, pass, timers, entered: () => entered, stage: it.find('replayStage') };
}

test('a medley fills the window once, goes through the kept drives, and gives everything back at its end', async () => {
  const it = openMedleyGarage(), { garage, asked, clock, find, stage, settled, pass, places, fullscreen } = it;
  const before = { type: find('replayCarType').value, saved: it.saved.length };
  garage.playMedley();
  // In the tap itself, before anything is read.
  assert.deepEqual([fullscreen.open, asked[0], it.viewer.garage.unattended()], [true, ['open', false], true]);
  await settled();
  const layer = it.named('medley'), title = it.named('medleyTitle');
  assert.deepEqual([layer.hidden, clock.paused, clock.loop, find('driveReplay').open], [false, false, false, true]);
  assert.match(title.children[1].textContent, /2026.*1:05/);
  assert.equal(title.children[0].textContent, 'carTab_supra');
  assert.ok(stage.children.every(child => Boolean(child.inert) === (child !== layer)));
  for (let i = 0; i < 4; i++) {
    clock.currentTime = 9.9;
    clock.heard.timeupdate();
    // The browser tells late that the garage was closed for a moment between two drives.
    find('driveReplay').open = false;
    find('driveReplay').listeners.toggle();
    await pass();
    await pass();
  }
  assert.deepEqual(asked.filter(([what]) => what === 'show').map(([, id]) => id), ['new', 'old', 'new', 'old', 'new']);
  assert.deepEqual(places, ['walk', 'walk', 'sofa', 'sofa', 'walk']);
  assert.deepEqual([it.entered(), fullscreen.open, find('driveReplay').open], [1, true, true]);
  const [hold, , end] = it.named('medleyBar').children;
  hold.onclick();
  assert.deepEqual([clock.paused, hold.textContent], [true, 'replayPlay']);
  hold.onclick();
  assert.deepEqual([clock.paused, hold.textContent], [false, 'replayPause']);
  // Ended in the dark, where the sound is down.
  clock.currentTime = 9.9;
  clock.heard.timeupdate();
  assert.equal(clock.volume, 0);
  end.onclick();
  await settled();
  assert.deepEqual([asked.at(-1), layer.hidden, clock.paused, clock.loop, clock.volume, it.timers.size], [['close', false], true, true, true, 1, 0]);
  assert.ok(stage.children.every(child => !child.inert));
  // Where a drive was watched from is nobody's choice: none of it is kept.
  assert.deepEqual([it.saved.length, find('replayCarType').value, it.viewer.garage.unattended(), it.acts.length], [before.saved, before.type, false, 0]);
});

test('a medley of one drive starts it over without reading it again, and one that cannot be read leads back', async () => {
  const one = openMedleyGarage({ rides: ['only'] });
  one.garage.playMedley();
  await one.settled();
  for (let i = 0; i < 2; i++) {
    one.clock.currentTime = 10;
    one.clock.heard.ended();
    await one.pass();
    assert.equal(one.clock.currentTime, 0);
  }
  assert.deepEqual([one.asked.filter(([what]) => what === 'show').length, one.places], [1, ['walk', 'sofa', 'walk']]);
  const none = openMedleyGarage({ broken: ['new', 'old'] });
  none.garage.playMedley();
  await none.settled();
  assert.deepEqual([none.asked.at(-1), none.fullscreen.open, none.named('medley').hidden], [['close', false], false, true]);
});

test('a medley ends when the window is given back, waits while the page is hidden, and starts only where it can', async () => {
  const it = openMedleyGarage();
  it.garage.playMedley();
  await it.settled();
  it.sheet.hidden = true;
  it.heard.visibilitychange();
  assert.equal(it.clock.paused, true);
  it.sheet.hidden = false;
  it.heard.visibilitychange();
  assert.equal(it.clock.paused, false);
  it.fullscreen.leave();
  assert.equal(it.asked.at(-1)[0], 'close');
  assert.equal(it.asked.filter(([what]) => what === 'close').length, 1);
  for (const given of [{ rides: [] }, { free: false }]) {
    const idle = openMedleyGarage(given);
    idle.garage.playMedley();
    await idle.settled();
    assert.deepEqual([idle.asked, idle.fullscreen.open], [[], false]);
  }
});

test('the button of the medley is on the wall where there are drives, and a tap on the bare picture only calls the buttons', async () => {
  const it = openMedleyGarage(), none = openMedleyGarage({ rides: [] });
  for (const [garage, hidden] of [[it, false], [none, true]]) {
    garage.garage.openAlbum();
    assert.equal(garage.named('medleyStart').hidden, hidden);
  }
  it.garage.playMedley();
  await it.settled();
  const bar = it.named('medleyBar'), layer = it.named('medley');
  await it.pass();
  assert.deepEqual([bar.dataset.shown, bar.inert], ['false', true]);
  layer.onclick();
  assert.deepEqual([bar.dataset.shown, bar.inert, it.clock.paused, it.asked.length], ['true', false, false, 2]);
  await it.pass();
  // A mouse that lies still is no hand, and a finger is heard by its tap.
  for (const event of [{ pointerType: 'mouse', clientX: 5, clientY: 5 }, { pointerType: 'mouse', clientX: 5, clientY: 5 }, { pointerType: 'touch', clientX: 9, clientY: 9 }]) layer.onpointermove(event);
  assert.equal(bar.dataset.shown, 'false');
  layer.onpointermove({ pointerType: 'mouse', clientX: 8, clientY: 5 });
  assert.equal(bar.dataset.shown, 'true');
});

test('within a drive the garage is watched from place after place, which reads nothing again and keeps nothing', async () => {
  const it = openMedleyGarage({ rides: ['only'] }), { clock, asked, places } = it;
  clock.duration = 60;
  it.garage.playMedley();
  await it.settled();
  await it.pass();
  for (const [time, seen] of [[6, 1], [7, 2], [13, 2], [14, 3], [21, 4], [58, 4]]) {
    clock.currentTime = time;
    clock.heard.timeupdate();
    assert.equal(places.length, seen, `at ${time} seconds`);
  }
  assert.deepEqual(places, ['walk', 'sofa', 'walk', 'sofa']);
  assert.deepEqual([asked.filter(([what]) => what === 'show').length, it.saved.length, it.acts.length, clock.paused, it.entered()], [1, 0, 0, false, 1]);
});

test('the screen of a phone is kept awake while a medley plays, and let go while it is held, hidden or over', async () => {
  const locks = [];
  let slow = null;
  const navigator = { wakeLock: { async request(kind) {
    const lock = { kind, released: false, async release() { this.released = true; } };
    if (slow) await new Promise(go => slow.push(go));
    locks.push(lock);
    return lock;
  } } };
  const it = openMedleyGarage({ navigator }), on = () => locks.filter(lock => !lock.released).length;
  it.garage.playMedley();
  await it.settled();
  assert.deepEqual([on(), locks[0].kind], [1, 'screen']);
  const [hold, , end] = it.named('medleyBar').children;
  hold.onclick();
  await it.settled();
  assert.equal(on(), 0);
  hold.onclick();
  await it.settled();
  assert.equal(on(), 1);
  // From drive to drive there is never more than one.
  for (let i = 0; i < 3; i++) {
    it.clock.currentTime = 9.9;
    it.clock.heard.timeupdate();
    await it.pass();
    await it.pass();
    assert.equal(on(), 1);
  }
  // One that is granted after the medley was held already is given back.
  hold.onclick();
  await it.settled();
  slow = [];
  hold.onclick();
  await it.settled();
  hold.onclick();
  for (const go of slow.splice(0)) go();
  await it.settled();
  assert.equal(on(), 0);
  slow = null;
  hold.onclick();
  await it.settled();
  assert.equal(on(), 1);
  end.onclick();
  await it.settled();
  assert.equal(on(), 0);
});

test('a sound that was changed for another and left standing plays on, unless the medley is held', async () => {
  const it = openMedleyGarage(), { clock } = it;
  it.garage.playMedley();
  await it.settled();
  // A player that is given another sound stops without telling so.
  clock.paused = true;
  clock.heard.canplay();
  assert.equal(clock.paused, false);
  it.named('medleyBar').children[0].onclick();
  clock.heard.canplay();
  assert.equal(clock.paused, true);
});

test('a finger lifted beside the buttons calls them without pressing one, and the keys are not lost with a button', async () => {
  const it = openMedleyGarage(), { sheet } = it;
  it.garage.playMedley();
  await it.settled();
  await it.pass();
  const layer = it.named('medley'), bar = it.named('medleyBar'), call = it.named('medleyCall');
  // For whoever has the screen read out, there is a button over the whole picture that tells what it does.
  assert.deepEqual([call.attributes['aria-label'], call.textContent, layer.children.includes(call), call.inert], ['medleyControls', '', true, undefined]);
  let taken = 0;
  const lift = target => layer.listeners.touchend({ target, cancelable: true, preventDefault() { taken++; } });
  bar.contains = node => bar.children.includes(node);
  lift(call);
  assert.deepEqual([bar.dataset.shown, taken, it.clock.paused], ['true', 1, false]);
  // On a button the tap goes its own way.
  lift(bar.children[0]);
  assert.equal(taken, 1);
  // A button that cannot be used any more is not the one in use either.
  let focused = 0, inert = false;
  layer.focus = () => { focused++; };
  sheet.activeElement = bar.children[1];
  Object.defineProperty(bar, 'inert', { get: () => inert, set(value) { inert = value; if (value) sheet.activeElement = null; } });
  await it.pass();
  assert.deepEqual([bar.dataset.shown, inert, focused], ['false', true, 1]);
});

test('the medley may watch a drive as a film, and leaves it at a cut of its own', async () => {
  const it = openMedleyGarage({ rides: ['only'], random: () => .99 });
  it.film.cuts = [4, 9, 14];
  it.garage.playMedley();
  await it.settled();
  assert.equal(it.places.at(-1), 'cinema');
  // It is left just before one of its own cuts.
  await it.pass();
  it.clock.duration = 60;
  for (const [time, places] of [[8.6, 1], [8.75, 2]]) {
    it.clock.currentTime = time;
    it.clock.heard.timeupdate();
    assert.equal(it.places.length, places, String(time));
  }
});

test('the cuts of the film are settled before the picture comes, wherever a drive is watched from first', async () => {
  const it = openMedleyGarage({ rides: ['only'] }), ask = it.viewer.filmCuts, dark = [];
  it.viewer.filmCuts = () => { dark.push(it.named('medleyCurtain').dataset.down); return ask(); };
  it.garage.playMedley();
  await it.settled();
  assert.deepEqual([it.places, dark], [['walk'], ['true']]);
});

test('the film is to be seen in the medley alone: the map does not offer it, and no word of the page names it', () => {
  const { made } = openGarage({ places: ['loft', 'road', 'dirt'] }), told = made.map(({ dataset, className, textContent }) => JSON.stringify([dataset, className, textContent]));
  assert.ok(told.some(text => text.includes('monitor')));
  assert.ok(!told.some(text => /cinema|シネマ/i.test(text)));
  for (const file of ['i18n.js', 'garage-help.html', 'drift-dna.js', 'replay-display.js']) assert.ok(!/cinema|シネマ/i.test(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')), file);
});
