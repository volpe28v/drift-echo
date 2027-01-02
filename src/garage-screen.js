// The garage: the 3D replay as a screen of its own in the page, with the things to choose laid over the picture.
// It fills the window only when asked to.
// The settings keep their original controls and handlers, which are only moved into the garage's trays.

// Paints a car can be given. `auto` takes the color read from the video, and `original` wears the video's own picture.
const garagePaints = {
  auto: null, white: [237, 237, 230], black: [45, 49, 56], red: [222, 38, 43],
  orange: [255, 123, 25], blue: [36, 104, 225], purple: [138, 65, 199],
  // The racing liveries of replay-racing.js, by the color of the paint under them.
  mrdBlade: [140, 10, 20], mrdStripe: [168, 13, 24],
};
// What a swatch shows where that is not the color itself.
const garageSwatches = {
  auto: 'conic-gradient(#ffb542,#e54652,#8567df,#4cbada,#49ca96,#ffb542)',
  mrdBlade: 'linear-gradient(135deg,#b80f1a 46%,#e0a63a 46% 56%,#0b0b0d 56%)',
  mrdStripe: 'linear-gradient(135deg,#a80d18 30%,#e0a63a 30% 37%,#f4f2ee 37% 63%,#e0a63a 63% 70%,#a80d18 70%)',
};
const garageSwatch = name => garageSwatches[name] ?? `rgb(${garagePaints[name].join(',')})`;

// The five shades a body is painted in, from one color. They tell the racing livery that goes over them, if there is one.
function garagePalette(id) {
  const own = isOwnBody(id), rgb = own ? ownBodies.card(id)?.color : garagePaints[id];
  if (!Array.isArray(rgb)) return null;
  return garageShades(rgb, own || id.startsWith('mrd') ? id : null);
}
function garageShades(rgb, livery = null) {
  const shades = [.84, .96, .70, .90, 1.08].map(shade => `rgb(${rgb.map(value => Math.min(255, Math.round(value * shade))).join(', ')})`);
  return livery ? Object.assign(shades, { racing: livery }) : shades;
}

// A paint that an edit stored, or null for one that is not known here. A car of one's own is not known for sure before the
// kept ones are read, and may be gone by then.
function knownGaragePaint(id) {
  if (isOwnBody(id)) return !ownBodies.loaded || ownBodies.card(id) ? id : null;
  return Object.hasOwn(garagePaints, id) || id === 'original' ? id : null;
}

// Which way a swipe over the car goes: 1 for the next car, -1 for the one before, 0 for anything else.
// On a picture shown on its side the finger runs down the screen to go along the picture.
function garageSwipe(from, to, turned) {
  const dx = turned ? to.y - from.y : to.x - from.x;
  const dy = turned ? from.x - to.x : to.y - from.y;
  if (Math.abs(dx) < 32 || Math.abs(dx) < 1.35 * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

// The small pictures of a row of cars, drawn again only where the cars have changed their state.
function drawCarIcons(row, typeOf, kit, wing) {
  const state = `${kit} ${wing}`;
  if (row.dataset.kit === state) return;
  row.dataset.kit = state;
  for (const car of row.children) drawCarTab(car.querySelector('canvas'), replayCarOf(typeOf(car), kit, wing));
}

// The choice of wings for a car: those that fit it, each as it stands on its tail, seen from behind.
function showWings(row, type, kit) {
  const state = `${type} ${kit}`, fitting = replayWingsFor(type);
  if (row.dataset.car === state) return;
  row.dataset.car = state;
  for (const choice of row.children) {
    choice.hidden = !fitting.includes(choice.dataset.wing);
    if (!choice.hidden) drawWingTab(choice.querySelector('canvas'), replayCarOf(type, kit, choice.dataset.wing));
  }
}
// The one that a car wears, when `wing` was asked for.
const wornWing = (type, wing) => replayWingsFor(type).includes(wing) ? wing : 'own';

// A car that turns on its stand, to be seen from every side. `draw` is given how far it has come round, for as long as
// `shown` says that somebody sees it. It stands still for whoever asked for less motion.
function createTurntable(draw, shown) {
  let turn = 0, next = null, turnedAt, drawnAt = 0;
  function step(now) {
    next = null;
    if (!shown()) return;
    if (turnedAt !== undefined) turn = (turn + Math.min(.1, (now - turnedAt) / 1000) * .5) % (Math.PI * 2);
    turnedAt = now;
    if (now - drawnAt > 30) {
      drawnAt = now;
      draw(turn);
    }
    next = requestAnimationFrame(step);
  }
  return {
    get turn() { return turn; },
    front() { turn = 0; },
    start() {
      turnedAt = undefined;
      const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (!still && globalThis.requestAnimationFrame && next === null) next = requestAnimationFrame(step);
    },
    stop() {
      if (next !== null) globalThis.cancelAnimationFrame?.(next);
      next = null;
    },
  };
}

function drawWingTab(canvas, model) {
  canvas.width = 168;
  canvas.height = 78;
  const ctx = canvas.getContext('2d'), faces = readLiveryMesh(model), wing = new Set(findReplayWing(faces, model));
  const lift = Math.max(...faces.flatMap(({ corners }) => corners.map(([, y]) => y)));
  const draw = (some, color) => {
    ctx.fillStyle = ctx.strokeStyle = color;
    for (const { corners } of some) {
      ctx.beginPath();
      for (const [, y, z] of corners) ctx.lineTo(84 + 330 * z, 6 + 290 * (lift - y));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  };
  draw(faces.filter(face => !wing.has(face) && face.corners.every(([x]) => x < .1)), '#8b96a1');
  draw(wing, '#ffffff');
}

// By material, as in `replayCarStuff`.
const carTabColors = ['#dddfe3', '#252a32', '#374655', '#98a5aa', '#fff6be', '#f14536', '#171a20', '#a2a8ae', '#f0a030', '#b8322a', '#dddfe3', '#252a32', '#252a32'];

// Small side profiles from the actual models, drawn without a WebGL context.
function drawCarTab(canvas, model) {
  canvas.width = 200;
  canvas.height = 88;
  const ctx = canvas.getContext('2d');
  const faces = readLiveryMesh(model);
  const depth = face => face.corners.reduce((z, point) => z + point[2], 0);
  faces.sort((a, b) => depth(a) - depth(b));
  for (const { corners, kind } of faces) {
    ctx.fillStyle = ctx.strokeStyle = carTabColors[kind];
    ctx.beginPath();
    for (const [x, y, z] of corners) ctx.lineTo(100 - 186 * x, 73 - 186 * y + 20 * z);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  for (const x of [model.axles.front, model.axles.rear]) {
    for (const [radius, color] of [[1, '#131519'], [.64, '#b1b9bf'], [.38, '#3f4850']]) {
      ctx.beginPath();
      ctx.arc(100 - 186 * x, 73 - 186 * model.wheelRadius + 20 * model.track, 186 * model.wheelRadius * radius, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
}

// `find` looks up the page's controls by id. `fullscreen` keeps the stage in the page or fills the window with it, and `clock` is the media
// the drive plays on. `save` keeps choices with the edit, `makeMovie` exports one, and `source` tells the address of
// the original video and where the drive starts in it. `prepare` reads the drive from the video when that is still to
// do, and tells whether there is one to show.
// `album` gives the drives that are kept on this device, to show their photos, step into one, and keep the one shown.
// With `album.tour` they can also be played one after another, as a medley: see `playMedley`.
// `left` is told when the garage is left.
function createGarageScreen({ find, viewer, filmedCar, clock, fullscreen, save, makeMovie, isExporting, source, pauseOutput,
  prepare = async () => true, album = null, left = () => {}, sheet = document, medleySetup = {} }) {
  const panel = find('driveReplay'), stage = find('replayStage'), canvas = find('replayCanvas');
  const type = find('replayCarType'), kit = find('replayCarKit'), wing = find('replayCarWing'), real = find('replayRealColor');

  function node(tag, parent, name, key) {
    const element = sheet.createElement(tag);
    element.className = name;
    if (key) {
      element.dataset.i18n = key;
      setUiText(element, key);
    }
    parent.append(element);
    return element;
  }
  function button(parent, name, key, run) {
    const made = node('button', parent, name, key);
    made.type = 'button';
    made.onclick = run;
    return made;
  }

  // What is laid over the picture: one tray at a time.
  const tray = node('section', stage, 'garageTray'), pages = {};
  const close = button(tray, 'garageClose', null, () => show(null));
  close.textContent = '×';
  bindUiText(close, () => close.setAttribute('aria-label', uiText('garageClose')));
  let active, paintId = null, entering = false, choosing = false;

  // Making a movie is offered under the picture, to start one at once. Filling the window, that is out of sight,
  // so the same button goes to the tray for as long as it is open.
  const dock = find('replayDock'), saving = panel.querySelector('.replaySaving');
  // How the movie is going and the button to save it follow whoever is making it: the studio while it is open.
  const made = [find('replaySave'), find('replaySaveStatus')];
  function show(name) {
    // The wall of photos is left for where the person was before they were sent to it.
    if (!name && active === 'album') viewer.act('return');
    active = name;
    (name === 'save' ? pages.save : dock).append(saving);
    tray.hidden = !name;
    for (const id in pages) pages[id].hidden = name !== id;
    tray.scrollTop = 0;
    if (name === 'map') markScene();
    if (!name) canvas.focus({ preventScroll: true });
  }
  for (const id of ['map', 'bench', 'save', 'time', 'album']) pages[id] = node('div', tray, `gPage ${id}`);

  // The map: every place in the garage, for whoever would rather not walk there.
  const map = pages.map;
  node('strong', map, '', 'garageMap');
  const grid = node('div', map, 'garageGrid');
  // They are told apart by what they are for: where the drive is watched from, which car is ridden in, and what
  // there is to do. Each kind has its name before its rows where the map is wide enough for that, and over them where
  // it is not. `rows` is how many rows of four its name stands beside.
  const kinds = {
    garageMapWatch: { walk: 'replayWalk', sofa: 'replaySofa', monitor: 'replayPlaceMonitor', drone: 'replayDrone' },
    garageMapRide: { ride: 'garageRide', tandem: 'replayTandemSeat' },
    garageMapDo: { bench: 'garageBench', laptop: 'garageAnalysis', save: 'garageSave', ...(album?.available ? { photos: 'garagePhotos' } : {}) },
  };
  const placeButtons = {};
  for (const [kind, places] of Object.entries(kinds)) {
    node('span', grid, 'garageKind', kind).dataset.rows = String(Math.ceil(Object.keys(places).length / 4));
    for (const [name, key] of Object.entries(places)) {
      placeButtons[name] = button(grid, '', key, () => {
        show(null);
        // Recording goes straight to where the movie is made.
        if (name === 'save') find('replayShift').onclick();
        else if (pages[name] && name !== 'bench') show(name);
        else viewer.act(name);
      });
      placeButtons[name].dataset.place = name;
    }
  }
  // The place around the course is chosen on the map as well. It stays open, to tell one place from the next. The choice
  // itself is the page's own, which shows the place and keeps it.
  const backdrop = find('replayBackdrop'), sceneButtons = [];
  if (backdrop.options.length) node('span', grid, 'garageKind', 'replayBackdrop').dataset.rows = String(Math.ceil(backdrop.options.length / 4));
  for (const place of backdrop.options) {
    const scene = button(grid, '', `garageScene_${place.value}`, () => {
      if (backdrop.disabled) return;
      backdrop.value = place.value;
      backdrop.onchange?.({ target: backdrop });
      markScene();
    });
    scene.dataset.scene = place.value;
    sceneButtons.push(scene);
  }
  // What lies on the floor of the garages is chosen the same way. The other places have a ground of their own.
  const floor = find('replayFloor'), floorButtons = [];
  if (floor?.options?.length) node('span', grid, 'garageKind', 'replayFloor').dataset.rows = '1';
  for (const { value } of floor?.options ?? []) {
    const choice = button(grid, '', `garageFloor_${value}`, () => {
      if (floor.disabled) return;
      floor.value = value;
      floor.onchange?.({ target: floor });
      markScene();
    });
    choice.dataset.floor = value;
    floorButtons.push(choice);
  }
  function markScene() {
    for (const scene of sceneButtons) {
      scene.setAttribute('aria-pressed', String(scene.dataset.scene === backdrop.value));
      scene.disabled = Boolean(backdrop.disabled);
    }
    for (const choice of floorButtons) {
      choice.setAttribute('aria-pressed', String(choice.dataset.floor === floor.value));
      choice.disabled = Boolean(floor.disabled) || !Object.hasOwn(replayGarageStyles, backdrop.value);
    }
  }
  // The place the person is at is marked on the map.
  function markPlace(view, spot, chasing) {
    const at = view === 'onboard' ? chasing ? 'tandem' : 'ride' : view === 'watch' ? spot === 'broadcast' ? 'monitor' : spot : view;
    for (const [name, place] of Object.entries(placeButtons)) place.setAttribute('aria-pressed', String(name === at));
  }

  // The photos on the wall: the drives that were kept, each a way into its own garage, and the way to keep this one.
  node('strong', pages.album, '', 'garagePhotos');
  const keep = button(pages.album, 'keepDrive', 'garageKeep', async () => {
    keep.disabled = true;
    setUiText(keepNote, 'garageKeeping');
    let kept = null;
    try {
      kept = await album.keep();
    } catch (error) {
      console.warn('Could not keep the drive:', error);
    }
    showAlbum();
    setUiText(keepNote, kept ? 'garageKept' : 'garageKeepFailed');
  });
  const keepNote = node('p', pages.album, 'keepNote');
  keepNote.setAttribute('role', 'status');
  const startMedley = album?.tour ? button(pages.album, 'medleyStart', 'medley', () => playMedley()) : null;
  const cards = node('div', pages.album, 'driveCards');
  function showAlbum() {
    const shown = album.shown();
    keep.hidden = !album.keepable();
    keep.disabled = Boolean(shown);
    setUiText(keep, shown ? 'garageKept' : 'garageKeep');
    setUiText(keepNote, '');
    cards.replaceChildren();
    if (startMedley) startMedley.hidden = !album.cards().length;
    for (const card of album.cards()) {
      const item = node('div', cards, 'driveCard');
      if (card.id === shown) item.setAttribute('aria-current', 'true');
      const open = button(item, 'driveOpen', null, () => {
        show(null);
        album.open(card.id);
      });
      // The drive of this garage is here already.
      open.disabled = card.id === shown;
      Object.assign(node('img', open, ''), { src: savedPhotoAddress(card.photo), alt: '' });
      node('span', open, '').textContent = drivePhotoCaption(card, uiLanguage);
      // Taking a photo down is asked twice: it cannot be undone.
      const drop = button(item, 'driveDrop', 'garageDrop', async () => {
        if (!drop.dataset.sure) {
          drop.dataset.sure = 'true';
          return setUiText(drop, 'garageDropSure');
        }
        drop.disabled = true;
        try {
          await album.remove(card.id);
        } catch (error) {
          // The photo stays up, and can be taken down again.
          console.warn('Could not take the photo down:', error);
        }
        if (active === 'album') showAlbum();
      });
    }
    if (!cards.childElementCount) node('p', cards, 'keepNote', 'garageNoPhotos');
  }
  node('p', map, '', 'garageHelp');
  // How the garage is used is told on a page of its own, which lies beside this one. It opens apart from the garage,
  // so that the drive is still there to come back to.
  const guide = node('a', map, 'garageGuide', 'garageGuide');
  Object.assign(guide, { href: 'garage-help.html', target: '_blank', rel: 'noopener' });
  map.append(find('replayTrackCar'));

  // The bench: the car's size, shape and paint.
  node('strong', pages.bench, '', 'garageBench');
  pages.bench.append(...panel.querySelectorAll('.driveReplaySize,.replayCarLook'));
  function rememberCar() {
    return save({ replayCarType: type.value, replayCarKit: kit.value, replayCarWing: wing.value, replayPaintId: paintId, replayRealColor: real.checked });
  }
  function choosePaint(id) {
    paintId = id;
    viewer.wearLamps?.(id);
    wear();
    viewer.setRealColor(id === 'original');
  }
  // The car takes its paint, and the pictures that go over it as soon as they are read.
  function wear() {
    const id = paintId;
    viewer.setPaint(garagePalette(id));
    if (!isOwnBody(id) || ownBodies.worn(id)) return;
    ownBodies.ready(id).then(ready => { if (ready && id === paintId) viewer.setPaint(garagePalette(id)); });
  }
  function namePaint(element, id) {
    if (!isOwnBody(id) && !ownBodies.card(id)) return setUiText(element, `paint_${id}`);
    bindUiText(element, () => { element.textContent = ownBodies.card(id)?.name || uiText('ownBody'); });
  }
  // The cars somebody made of their own, by their pictures. They are laid again whenever one is kept or let go of.
  function ownRow(parent, select) {
    const row = node('div', parent, 'ownBodies');
    const lay = () => {
      row.hidden = !ownBodies.cards.length;
      if (row.childElementCount) row.replaceChildren();
      for (const card of ownBodies.cards) {
        const body = button(row, '', null, () => select(card));
        body.dataset.paint = card.id;
        const address = savedPhotoAddress(card.photo);
        if (address) {
          const photo = node('img', body, '');
          photo.alt = '';
          photo.src = address;
        }
        const name = node('span', body, '');
        bindUiText(name, () => { name.textContent = card.name || uiText('ownBody'); });
      }
    };
    lay();
    return { row, lay };
  }
  function swatches(parent, select) {
    const row = node('div', parent, 'garageSwatches');
    for (const name of Object.keys(garagePaints)) {
      const swatch = button(row, '', null, () => select(name));
      swatch.dataset.paint = name;
      swatch.style.setProperty('--body-color', garageSwatch(name));
      bindUiText(swatch, () => {
        swatch.title = uiText(`paint_${name}`);
        swatch.setAttribute('aria-label', swatch.title);
      });
    }
    return row;
  }
  function mark(row, id) {
    for (const swatch of row.children) swatch.setAttribute('aria-pressed', String(swatch.dataset.paint === id));
  }

  // Before the first drive, the car is chosen on a screen of its own: in the pit, on its mat.
  // The mat in the garage opens the same screen again, with the finer settings beside it.
  const setup = node('section', stage, 'garageSetup');
  setup.hidden = true;
  setup.setAttribute('role', 'dialog');
  setup.setAttribute('aria-modal', 'true');
  setup.setAttribute('aria-labelledby', 'garageChooseTitle');
  const display = node('div', setup, 'carDisplay');
  button(display, 'setupExit', 'garageExit', leave);
  const preview = node('canvas', display, 'carPreview');
  preview.width = 760;
  preview.height = 420;
  const form = node('div', setup, 'carForm');
  node('small', form, '').textContent = 'DRIFT ECHO   /   GARAGE';
  const head = node('div', form, 'pitHead');
  const title = node('h2', head, '', 'garageChoose');
  title.id = 'garageChooseTitle';
  // On the mat there is more to set than fits one sheet: the car itself on one, how it sounds and shows on the other.
  // Before the first drive there is the first sheet alone, with no tabs over it.
  const tabs = node('div', head, 'pitTabs'), pitTabs = {}, pitPanels = {};
  tabs.setAttribute('role', 'tablist');
  bindUiText(tabs, () => tabs.setAttribute('aria-label', uiText('garageBench')));
  const pitSheets = ['body', 'drive'];
  for (const [index, name] of pitSheets.entries()) {
    const tab = pitTabs[name] = button(tabs, '', `pitTab_${name}`, () => showPitTab(name));
    tab.id = `pitTab_${name}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `pitPanel_${name}`);
    tab.onkeydown = event => {
      let target;
      if (event.key === 'Home') target = pitSheets[0];
      else if (event.key === 'End') target = pitSheets.at(-1);
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        target = pitSheets[(index + (event.key === 'ArrowRight' ? 1 : -1) + pitSheets.length) % pitSheets.length];
      } else return;
      event.preventDefault();
      showPitTab(target);
      pitTabs[target].focus();
    };
    pitPanels[name] = node('div', form, `pitPanel ${name}`);
    pitPanels[name].id = `pitPanel_${name}`;
  }
  function showPitTab(name) {
    tabs.hidden = !pit;
    for (const id of pitSheets) {
      const tab = pitTabs[id], panel = pitPanels[id], shown = id === name;
      tab.setAttribute('aria-selected', String(shown));
      tab.tabIndex = shown ? 0 : -1;
      panel.hidden = !shown;
      if (pit) {
        panel.setAttribute('role', 'tabpanel');
        panel.setAttribute('aria-labelledby', tab.id);
      } else {
        panel.removeAttribute('role');
        panel.removeAttribute('aria-labelledby');
      }
    }
  }
  const body = pitPanels.body;
  // A part of the page goes where it is set, as it is: what listens to it and reads it finds it by its name as before.
  const pagePart = id => find(id).closest?.('label, .driveReplaySize') ?? find(id);
  const model = type.cloneNode(true);
  model.id = 'garageModel';
  model.disabled = false;
  bindUiText(model, () => model.setAttribute('aria-label', uiText('replayCarType')));
  body.append(model);
  // The cars are shown as they are in the effect's own tabs: drawn, to pick by sight.
  const lineup = node('div', body, 'carLineup');
  lineup.setAttribute('role', 'group');
  function showLineup() {
    if (!lineup.childElementCount) {
      for (const option of model.options) {
        const car = button(lineup, '', null, () => {
          if (model.disabled) return;
          model.value = option.value;
          refreshCar();
        });
        car.dataset.car = option.value;
        node('canvas', car, '');
        node('span', car, '', `carTab_${option.value}`);
      }
    }
    for (const car of lineup.children) {
      car.setAttribute('aria-pressed', String(car.dataset.car === model.value));
      car.disabled = model.disabled;
    }
  }
  // Each of them with its aero, or as it left the works.
  const kits = node('div', body, 'carKits');
  kits.setAttribute('role', 'group');
  bindUiText(kits, () => kits.setAttribute('aria-label', uiText('replayCarKit')));
  let draftKit, priorKit;
  for (const name of ['aero', 'stock']) {
    button(kits, '', `carKit_${name}`, () => {
      if (model.disabled) return;
      draftKit = name;
      refreshCar();
    }).dataset.kit = name;
  }
  function showKits() {
    for (const choice of kits.children) {
      choice.setAttribute('aria-pressed', String(choice.dataset.kit === draftKit));
      choice.disabled = model.disabled;
    }
    drawCarIcons(lineup, car => car.dataset.car, draftKit, draftWing);
  }
  // And with another wing than its own, or none.
  const wings = node('div', body, 'carWings');
  wings.setAttribute('role', 'group');
  bindUiText(wings, () => wings.setAttribute('aria-label', uiText('replayCarWing')));
  let draftWing, priorWing;
  for (const name of replayCarWings) {
    const choice = button(wings, '', null, () => {
      if (model.disabled) return;
      draftWing = name;
      refreshCar();
    });
    choice.dataset.wing = name;
    node('canvas', choice, '').setAttribute('aria-hidden', 'true');
    node('span', choice, '', `carWing_${name}`);
  }
  function showWingChoice() {
    const worn = wornWing(model.value, draftWing);
    for (const choice of wings.children) {
      choice.setAttribute('aria-pressed', String(choice.dataset.wing === worn));
      choice.disabled = model.disabled;
    }
    showWings(wings, model.value, draftKit);
  }
  const pager = node('div', display, 'carPager');
  pager.setAttribute('aria-hidden', 'true');
  const dots = Array.from(model.options, () => node('span', pager, ''));
  // Native fullscreen can suppress the CSS rotation even on an upright phone.
  const rotatedDisplay = () => getComputedStyle(stage).transform !== 'none';
  let swipe;
  display.onpointerdown = event => {
    if (model.disabled || event.button !== 0 || event.target.closest('button, label')) return;
    if (!event.isPrimary) {
      swipe = null;
      return;
    }
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, turned: rotatedDisplay() };
    display.setPointerCapture(event.pointerId);
  };
  display.onpointercancel = display.onlostpointercapture = event => {
    if (swipe?.id === event.pointerId) swipe = null;
  };
  display.onpointerup = event => {
    if (swipe?.id !== event.pointerId) return;
    const from = swipe;
    swipe = null;
    if (setup.hidden || from.turned !== rotatedDisplay()) return;
    const step = garageSwipe(from, { x: event.clientX, y: event.clientY }, from.turned);
    if (!step) return;
    const count = model.options.length;
    model.selectedIndex = (model.selectedIndex + step + count) % count;
    refreshCar();
  };
  const colorName = node('div', body, 'paintName');
  let draft, prior, putLampsBack, pit = false, wasPlaying = false;
  const colors = swatches(body, id => {
    draft = id;
    refreshCar();
  });
  // A car of one's own brings the shape it was made for.
  const own = ownRow(body, card => {
    draft = card.id;
    if (!model.disabled && [...model.options].some(option => option.value === card.carType)) {
      model.value = card.carType;
      draftKit = card.carKit;
      draftWing = card.carWing ?? 'own';
    }
    refreshCar();
    ownBodies.ready(card.id).then(ready => { if (ready && draft === card.id && !setup.hidden) drawCar(); });
  });
  const ownTools = node('div', body, 'ownTools');
  const makeOwn = button(ownTools, 'makeOwn', 'captureStart', () => captureCar());
  const mendOwn = button(ownTools, '', 'captureMend', () => captureCar(draft));
  const dropOwn = button(ownTools, '', 'garageDrop', async () => {
    if (!dropOwn.dataset.sure) {
      dropOwn.dataset.sure = 'true';
      return setUiText(dropOwn, 'garageDropSure');
    }
    try {
      await ownBodies.remove(draft);
    } catch (error) {
      console.warn('Could not let go of a car:', error);
    }
  });
  function showOwnTools() {
    mendOwn.hidden = !isOwnBody(draft);
    // A kept car that has no name of its kind cannot be worn, but it can be let go of.
    dropOwn.hidden = mendOwn.hidden && !ownBodies.card(draft);
    delete dropOwn.dataset.sure;
    setUiText(dropOwn, 'garageDrop');
    mark(own.row, draft);
  }
  // The photos are taken on a screen of its own over the page, held as the phone is held.
  async function captureCar(id = null) {
    if (capture.open) return;
    if (fullscreen.open) fullscreen.leave();
    const card = id && ownBodies.card(id);
    if (id && !await ownBodies.ready(id)) return;
    turntable.stop();
    const made = await capture.start({ carType: card?.carType ?? model.value, carKit: card?.carKit ?? draftKit,
      carWing: card ? card.carWing ?? 'own' : wornWing(model.value, draftWing), card, views: id ? ownBodies.worn(id)?.views : null, light: id ? ownBodies.worn(id)?.light : 1 });
    if (setup.hidden) return;
    if (made) {
      draft = made;
      const card = ownBodies.card(made);
      if (!model.disabled && card) {
        model.value = card.carType;
        draftKit = card.carKit;
        draftWing = card.carWing ?? 'own';
      }
    }
    startTurning();
    refreshCar();
  }
  const capture = createCaptureScreen({ viewer, sheet });
  const cutout = button(body, 'useCutout', 'replayRealColor', () => {
    draft = draft === 'original' ? 'auto' : 'original';
    refreshCar();
  });
  const notice = node('div', display, 'cutoutNotice');
  notice.setAttribute('role', 'status');
  // The car turns on its stand while it is chosen, to be seen from every side.
  const sizeInput = find('replayCarSize');
  const drawCar = () => viewer.previewCar(preview, draft === 'original' ? null : garagePalette(draft), turntable.turn, Number(sizeInput.value) / 100 || 1);
  const turntable = createTurntable(drawCar, () => !setup.hidden);
  // The size shows beside the mat as it is changed, also where the car does not turn.
  sizeInput.addEventListener?.('input', () => { if (!setup.hidden && draft !== 'original') drawCar(); });
  function startTurning() {
    turntable.front();
    turntable.start();
  }
  function refreshCar() {
    dots.forEach((dot, index) => dot.classList.toggle('current', index === model.selectedIndex));
    showLineup();
    showKits();
    showWingChoice();
    showPodChoice();
    const original = draft === 'original';
    start.disabled = original;
    notice.hidden = true;
    cutout.setAttribute('aria-pressed', String(original));
    if (!original && real.checked) viewer.setRealColor(false);
    viewer.setCarType(model.value);
    viewer.setCarKit(draftKit);
    viewer.setCarWing(draftWing);
    mark(colors, draft);
    namePaint(colorName, draft);
    showOwnTools();
    if (original) viewer.setRealColor(true);
    // A car photographed with its headlamps up comes with them up.
    viewer.wearLamps?.(draft);
    if (!original) drawCar();
  }
  model.onchange = refreshCar;
  // Its size is set with the car, once the garage is open. Engine, tires, lamps, dust and the second car have the other sheet.
  body.append(pagePart('replayCarSize'));
  pitPanels.drive.append(pagePart('replayEngine'), find('replayEngineStatus'));
  const toggles = node('div', pitPanels.drive, 'pitToggles');
  toggles.append(...['replayTires', 'replayCarLights', 'replayCarPods', 'replayRallySmoke', 'replayChaseCar'].map(pagePart));
  // Only a car that folds its headlamps away has something to choose there.
  const podChoice = pagePart('replayCarPods'), lightChoice = pagePart('replayCarLights');
  // Its shape changes with it, also where the car does not turn. Heard here, the change has been told to the car already.
  for (const part of [podChoice, lightChoice]) part.addEventListener?.('change', () => { if (!setup.hidden && draft !== 'original') drawCar(); });
  function showPodChoice() {
    const shape = replayCarOf(model.value, draftKit);
    podChoice.hidden = !shape.pods;
  }
  // The mat is chosen where it is seen: over the picture of the car that stands on it.
  const matChoice = pagePart('replayPitMat');
  matChoice.classList.add('pitMat');
  display.append(matChoice);
  // It changes under the car at once, also where the car does not turn.
  find('replayPitMat').addEventListener?.('change', () => { if (!setup.hidden && draft !== 'original') drawCar(); });
  const start = button(form, 'startDrive', 'garageStart', () => {
    if (setup.hidden) return;
    choosePaint(draft);
    rememberCar();
    const back = pit, resume = wasPlaying;
    closeSetup();
    if (!back) return startDrive();
    // Back where the visitor stood, with the drive running as it was.
    canvas.focus({ preventScroll: true });
    if (resume) clock.play().catch(() => {});
  });
  function closeSetup() {
    swipe = null;
    choosing = false;
    setup.hidden = true;
    turntable.stop();
    for (const child of stage.children) if (child !== setup) child.inert = false;
    stage.classList.remove('choosingCar');
    prior = null;
    // The pit is left for where the person was before they were sent to it.
    if (pit) viewer.act('return');
    pit = false;
  }
  function cancelSetup() {
    if (!prior) return;
    // Leaving from the pit keeps the car as it drove. Before the first drive nothing was chosen yet.
    if (!pit) draft = 'auto';
    viewer.setRealColor(pit && paintId === 'original');
    viewer.setCarType(prior);
    viewer.setCarKit(priorKit);
    viewer.setCarWing(priorWing);
    putLampsBack?.();
    closeSetup();
  }
  function openPit() {
    if (choosing) return;
    show(null);
    wasPlaying = !clock.paused;
    pickCar(true);
  }
  function pickCar(fromPit = false) {
    pit = fromPit;
    setup.dataset.pit = String(pit);
    showPitTab('body');
    setUiText(title, pit ? 'garageBench' : 'garageChoose');
    setUiText(start, pit ? 'garagePitDone' : 'garageStart');
    clock.pause();
    pager.hidden = model.disabled = type.disabled;
    cutout.hidden = real.disabled;
    tip.hidden = true;
    prior = model.value = type.value;
    priorKit = draftKit = kit.value;
    priorWing = draftWing = wing.value;
    putLampsBack = viewer.keepLamps?.();
    // A painted car is the first offer, as reading the filmed one from the video takes long. In the pit it is the car as
    // it drives.
    draft = pit ? (paintId === 'original' && real.disabled ? 'auto' : paintId ?? 'auto') : 'auto';
    choosing = true;
    setup.hidden = false;
    stage.classList.add('choosingCar');
    startTurning();
    for (const child of stage.children) if (child !== setup) child.inert = true;
    refreshCar();
    model.focus({ preventScroll: true });
  }

  // Every movie is made in the studio, which the one button opens: of the view, or of the footage turning into 3D.
  node('strong', pages.save, '', 'garageSave');
  const editor = createShiftEditor({
    stage, node, button, viewer, sizeInput: find('replayCarSize'), backdropInput: find('replayBackdrop'), floorInput: find('replayFloor'),
    close(resume) {
      saving.append(...made);
      if (!panel.open) return;
      // Filling the window, the way back is the tray it was opened from. In the page its buttons are under the picture.
      show(fullscreen.open ? 'save' : null);
      find('replayShift').focus({ preventScroll: true });
      if (resume) clock.play().catch(() => {});
    },
    exportMovie: (settings, progress) => makeMovie(settings, progress),
  });
  find('replayShift').onclick = () => {
    const playing = !clock.paused, { url, start: driveStart, filmed = true, engine } = source();
    clock.pause();
    show(null);
    editor.done.append(...made);
    editor.open(url, driveStart, playing, filmed, engine);
  };

  // The effect's own tabs and the garage share a single choice of car.
  const cars = find('shiftCars'), shiftKits = find('shiftKits'), shiftWings = find('shiftWings');
  bindUiText(shiftKits, () => shiftKits.setAttribute('aria-label', uiText('replayCarKit')));
  bindUiText(shiftWings, () => shiftWings.setAttribute('aria-label', uiText('replayCarWing')));
  function syncCarTabs() {
    if (find('visualMode').value !== 'shift') return;
    if (!cars.childElementCount) {
      for (const option of type.options) {
        const label = node('label', cars, '');
        const input = node('input', label, '');
        input.type = 'radio';
        input.name = 'shiftCar';
        input.value = option.value;
        input.onchange = () => {
          if (!input.checked || isExporting()) return;
          viewer.setCarType(input.value);
          syncCarTabs();
        };
        const icon = node('canvas', label, '');
        icon.setAttribute('aria-hidden', 'true');
        node('span', label, '', `carTab_${option.value}`);
      }
      for (const name of ['aero', 'stock']) {
        const label = node('label', shiftKits, ''), input = node('input', label, '');
        Object.assign(input, { type: 'radio', name: 'shiftKit', value: name });
        input.onchange = () => {
          if (!input.checked || isExporting()) return;
          viewer.setCarKit(name);
          syncCarTabs();
        };
        node('span', label, '', `carKit_${name}`);
      }
      for (const name of replayCarWings) {
        const label = node('label', shiftWings, ''), input = node('input', label, '');
        label.dataset.wing = name;
        Object.assign(input, { type: 'radio', name: 'shiftWing', value: name });
        input.onchange = () => {
          if (!input.checked || isExporting()) return;
          viewer.setCarWing(name);
          syncCarTabs();
        };
        node('canvas', label, '').setAttribute('aria-hidden', 'true');
        node('span', label, '', `carWing_${name}`);
      }
    }
    for (const input of cars.elements) input.checked = input.value === type.value;
    for (const input of shiftKits.elements) input.checked = input.value === kit.value;
    for (const input of shiftWings.elements) input.checked = input.value === wornWing(type.value, wing.value);
    drawCarIcons(cars, label => label.querySelector('input').value, kit.value, wing.value);
    showWings(shiftWings, type.value, kit.value);
    drawShiftCar();
  }

  // The effect's own paint: the car as it was filmed unless another is chosen, whatever the garage's car wears.
  const shiftPaints = find('shiftPaints');
  let shiftPaint = 'original';
  // The car as it is chosen here, turning on its mat. The colors of the video are read only when the movie is made, so
  // until then a car in them stands in gray, and says so.
  const shiftPreview = find('shiftPreview'), shiftCanvas = find('shiftPreviewCar'), shiftSize = find('shiftSize');
  function drawShiftCar() {
    if (find('visualMode').value !== 'shift' || isExporting()) return;
    const palette = garagePalette(shiftPaint);
    let drawn = false;
    try {
      // The color it was filmed in is known, near enough, from the moment the car is chosen.
      const filmed = palette ? null : filmedCar?.(viewer.shownModel) ?? null, picture = shiftPaint === 'original' ? filmed?.picture ?? null : null;
      const note = find('shiftPreviewNote');
      note.hidden = Boolean(palette || (filmed && (shiftPaint !== 'original' || filmed.read)));
      if (!note.hidden) setUiText(note, filmed ? 'shiftPreviewGlimpse' : 'shiftPreviewNote');
      drawn = viewer.previewCar(shiftCanvas, palette ?? filmed?.paint, shiftTable.turn, Number(shiftSize.value) / 100 || 1, true, picture);
    } catch (error) {
      console.warn('Could not draw the chosen car:', error);
    }
    shiftPreview.hidden = !drawn;
  }
  let shiftSeen = false;
  const shiftTable = createTurntable(drawShiftCar, () => shiftSeen);
  // It turns only while it is on the screen.
  if (globalThis.IntersectionObserver) new IntersectionObserver(entries => {
    shiftSeen = entries.at(-1).isIntersecting;
    if (shiftSeen) shiftTable.start();
    else shiftTable.stop();
  }).observe(shiftCanvas);
  shiftSize.addEventListener?.('input', drawShiftCar);
  const shiftOwn = ownRow(find('shiftOwn'), card => {
    if (isExporting()) return;
    setShiftPaint(card.id);
    viewer.setCarType(card.carType);
    viewer.setCarKit(card.carKit);
    viewer.setCarWing(card.carWing ?? 'own');
    viewer.wearLamps?.(card.id);
    syncCarTabs();
  });
  function showShiftPaint() {
    mark(shiftPaints, shiftPaint);
    mark(shiftOwn.row, shiftPaint);
    namePaint(find('shiftPaintName'), shiftPaint);
  }
  function setShiftPaint(id) {
    shiftPaint = knownGaragePaint(id) ?? 'original';
    showShiftPaint();
    drawShiftCar();
    const chosen = shiftPaint;
    if (isOwnBody(chosen)) ownBodies.ready(chosen).then(ready => { if (ready && chosen === shiftPaint) drawShiftCar(); });
  }
  function pickShiftPaint(name) {
    viewer.wearLamps?.(name);
    setShiftPaint(name);
  }
  for (const name of ['original', ...Object.keys(garagePaints)]) {
    const swatch = name === 'original' ? button(shiftPaints, '', 'shiftPaintOriginal', () => pickShiftPaint(name))
      : button(shiftPaints, '', null, () => pickShiftPaint(name));
    swatch.dataset.paint = name;
    if (name !== 'original') {
      swatch.style.setProperty('--body-color', garageSwatch(name));
      bindUiText(swatch, () => {
        swatch.title = uiText(`paint_${name}`);
        swatch.setAttribute('aria-label', swatch.title);
      });
    }
  }
  showShiftPaint();
  // A car that is gone leaves the paint that was there before it.
  ownBodies.watch(() => {
    viewer.showDisplay?.();
    own.lay();
    shiftOwn.lay();
    if (isOwnBody(shiftPaint)) setShiftPaint(shiftPaint);
    else showShiftPaint();
    if (isOwnBody(paintId)) {
      paintId = knownGaragePaint(paintId) ?? 'auto';
      wear();
    }
    if (setup.hidden || capture.open) return;
    draft = knownGaragePaint(draft) ?? 'auto';
    refreshCar();
  });

  // Time: where the drive is, and how fast it runs.
  node('strong', pages.time, '', 'garageTime');
  // Filling the window, the time is in its tray. In the page it lies under the picture, always at hand.
  const timeBox = node('div', pages.time, 'gClock');
  timeBox.append(panel.querySelector('.driveReplayTransport'));
  const speeds = [.25, .5, 1, 2].map(rate => {
    const speed = button(timeBox, '', null, () => {
      clock.playbackRate = rate;
      updateRate();
    });
    speed.textContent = `${rate}×`;
    speed.dataset.rate = rate;
    return speed;
  });
  function updateRate() {
    for (const speed of speeds) speed.setAttribute('aria-pressed', Number(speed.dataset.rate) === clock.playbackRate);
  }
  updateRate();
  function layTime() {
    (fullscreen.open ? pages.time : find('garageClock')).append(timeBox);
  }
  fullscreen.changed = full => {
    layTime();
    // Where the window is given back, by whatever way, the medley is over.
    if (!full) medley?.stop();
  };
  layTime();

  // The few buttons that float over the picture.
  const back = button(stage, 'gFloat gBack', 'garageExit', () => active ? show(null) : viewer.act('back'));
  button(stage, 'gFloat gMap', 'garageMap', () => show('map'));
  button(stage, 'gFloat gTime', 'garageTime', () => show('time'));
  const focusCar = button(stage, 'gFloat gFocusCar', 'garageFocusCar', () => {
    viewer.act('focusCar');
    canvas.focus({ preventScroll: true });
  });
  focusCar.hidden = true;
  const seat = button(stage, 'gFloat gSeat', 'garageSeat', () => viewer.act('next'));
  // What the pilot of the drone reads over the picture can be put away, to see the drive alone.
  let readings = true;
  const droneReadings = button(stage, 'gFloat gReadings', 'garageReadingsOn', () => {
    readings = !readings;
    setUiText(droneReadings, readings ? 'garageReadingsOn' : 'garageReadingsOff');
    viewer.setDroneReadings(readings);
  });
  droneReadings.hidden = true;
  // In the seat of a car that folds its headlamps away the driver lifts them, at the switch on the dash, and lights them in any other.
  let podsUp = false, lit = null;
  const pods = button(stage, 'gFloat gReadings gPods', 'garagePodsUp', () => {
    if (lit === null) {
      viewer.foldLamps(!podsUp, true);
      return save({ replayCarPods: podsUp });
    }
    viewer.switchLights(!lit);
    save({ replayCarLights: lit });
  });
  pods.hidden = true;
  // The button that fills the window is above the picture in the page, and over it once the window is filled.
  const full = find('replayFull');
  full.className = 'gFloat gFull';
  stage.append(full);
  find('garageFull').onclick = () => full.click();
  find('garageLeave').onclick = leave;
  const tip = node('div', stage, 'gTip', 'garageHelp');
  let tipOwed = false;

  let timer, waiting = false;
  // `ready` is for a drive that is at hand, and is gone to without the door.
  async function enter(ready = false) {
    if (waiting) return;
    pauseOutput();
    // The door is under the car that was chosen. Its drive is read first, which takes a while the first time.
    waiting = true;
    try {
      if (!ready && !(await prepare())) return;
    } finally {
      waiting = false;
    }
    entering = true;
    panel.open = true;
    panel.ontoggle();
    if (canvas.hidden) {
      entering = false;
      return;
    }
    show(null);
    updateRate();
    fullscreen.stay(true);
    panel.scrollIntoView?.({ block: 'start' });
    entering = false;
    if (!paintId) return pickCar();
    startDrive();
  }
  // How to walk is told for a while, to someone who is on foot.
  function showTip() {
    tip.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { tip.hidden = true; }, 4600);
  }
  // A visit starts on the sofa, with the whole of the drive in view. How to walk is told once the person stands up.
  function startDrive() {
    viewer.act('sofa');
    tipOwed = true;
    canvas.focus({ preventScroll: true });
    if (clock.paused) find('replayPlay').click();
  }
  function leave() {
    shut();
    left();
  }
  function shut() {
    analysis.close();
    cancelSetup();
    show(null);
    fullscreen.leave();
    fullscreen.stay(false);
    panel.open = false;
    clock.pause();
  }

  // The medley: the kept drives one after another over the whole window, each as it was set up and from one after another
  // of the places that the map has to watch from, or as a film of it, which is to be seen here alone.
  // `album.tour` has the page's part: `free` tells whether there is nothing in the way,
  // `open` is told where it starts from, `show` puts a drive into the garage, and `close` puts back what was there before.
  let riding = null, looped;
  const medley = album?.tour ? createMedleyScreen({
    stage, node, button, clock, sheet, places: [...Object.keys(kinds.garageMapWatch), medleyFilm.place], closed: endMedley,
    carName: () => ownBodies.card(paintId)?.name || uiText(`carTab_${type.value}`),
    look: place => viewer.settle(place),
    cuts: place => place === medleyFilm.place ? viewer.filmCuts() : [],
    async show({ id }, place, still) {
      // The same drive again is there already.
      if (riding === id) clock.currentTime = 0;
      else {
        riding = null;
        let shown = false;
        try {
          shown = await album.tour.show(id, still);
        } finally {
          // It is closed to take the drive before away. The dark and the buttons are in it, so it opens again, drive or no drive.
          if (still()) panel.open = true;
        }
        if (!shown || !still()) return false;
        entering = true;
        try {
          panel.ontoggle();
        } finally {
          entering = false;
        }
        if (canvas.hidden) return false;
        // A car of one's own is not seen without its pictures first.
        if (isOwnBody(paintId)) await ownBodies.ready(paintId).catch(() => false);
        if (!still()) return false;
        riding = id;
        updateRate();
      }
      clock.loop = false;
      viewer.settle(place);
      // Its cuts take a while to settle, and here it is still dark.
      viewer.filmCuts();
      return true;
    },
    ...medleySetup,
  }) : null;
  // To be called in the tap itself: the window can be filled, and a sound be started, only there. Both then last from drive
  // to drive.
  function playMedley() {
    const rides = medley && !medley.on && !waiting && album.tour.free() ? album.cards() : [];
    if (!rides.length) return;
    pauseOutput();
    analysis.close();
    cancelSetup();
    show(null);
    riding = null;
    looped = clock.loop;
    album.tour.open(panel.open);
    panel.open = true;
    for (const child of stage.children) if (child !== medley.layer) child.inert = true;
    stage.classList.add('playingMedley');
    medley.start(rides);
    if (!fullscreen.open) fullscreen.enter();
  }
  function endMedley() {
    for (const child of stage.children) child.inert = false;
    stage.classList.remove('playingMedley');
    clock.loop = looped;
    shut();
    album.tour.close();
  }
  function openAlbum() {
    if (!album?.available) return;
    showAlbum();
    show('album');
  }

  // The laptop beside the monitor: the drive in numbers, laid over the garage until it is closed.
  const analysis = createAnalysisScreen({
    stage, node, button, viewer, clock, source, turned: () => getComputedStyle(stage).transform !== 'none',
    closed: () => {
      // The laptop is left for where the person was before they were sent to it.
      viewer.act('return');
      viewer.sync();
      canvas.focus({ preventScroll: true });
    },
  });

  // What the replay tells the garage as it goes.
  viewer.attach({
    reading: () => analysis.open,
    openAnalysis() {
      show(null);
      analysis.show();
    },
    openAlbum,
    unattended: () => Boolean(medley?.on),
    entering: () => entering,
    choosing: () => choosing,
    leave,
    openBench: () => openPit(),
    // A car on the stand was set up another way. The one that drives is the same car, and changes with it.
    carRefitted({ id, carType, carKit, carWing }) {
      if (paintId !== id || type.value !== carType) return;
      viewer.setCarKit(carKit);
      viewer.setCarWing(carWing);
      rememberCar();
    },
    viewChanged(view, spot, chasing = false, bare = false) {
      markPlace(view, spot, chasing);
      seat.hidden = view !== 'onboard';
      droneReadings.hidden = view !== 'drone';
      // How to walk is told only to someone on foot: the first time they are, in a visit.
      if (view !== 'watch' || spot !== 'walk') tip.hidden = true;
      else if (tipOwed) {
        tipOwed = false;
        showTip();
      }
      setUiText(back, view === 'onboard' ? 'replayGetOut' : view === 'watch' && spot === 'walk' ? 'garageExit' : 'replayStepBack');
      stage.dataset.mode = view === 'watch' ? spot : view;
      stage.dataset.bare = String(bare);
    },
    // The headlamps can be lifted from here, or folded away again: { raised }, or switched on and off: { lit }. Null where they cannot.
    foldingChanged(state) {
      pods.hidden = !state;
      if (!state) return;
      lit = state.lit ?? null;
      podsUp = Boolean(state.raised);
      setUiText(pods, lit === null ? podsUp ? 'garagePodsDown' : 'garagePodsUp' : lit ? 'garageLightsOff' : 'garageLightsOn');
    },
    trackingChanged(lost) {
      focusCar.hidden = !lost;
    },
    liveryChanged(state) {
      if (setup.hidden || draft !== 'original') return;
      if (state === 'failed') {
        // The filmed car must not hold up the drive where the video cannot give it: a painted one takes its place.
        draft = 'auto';
        refreshCar();
        notice.hidden = false;
        setUiText(notice, 'replayNoColor');
        return;
      }
      start.disabled = state !== 'ready';
      notice.hidden = state === 'ready';
      setUiText(notice, state === 'loading' ? 'replayReadingColor' : '');
      drawCar();
    },
  });

  panel.querySelector('summary').onclick = event => {
    event.preventDefault();
    if (panel.open) leave();
    else return enter();
  };
  stage.addEventListener('pointerdown', event => {
    tip.hidden = true;
    if (active && !tray.contains(event.target)) {
      show(null);
      event.stopPropagation();
    }
  }, true);
  panel.addEventListener('toggle', () => {
    // A medley closes and opens it from drive to drive, and keeps the window.
    if (panel.open || medley?.on) return;
    analysis.close();
    editor.dismiss();
    cancelSetup();
    if (fullscreen.open) fullscreen.leave();
    fullscreen.stay(false);
  });

  return {
    enter,
    leave,
    openAlbum,
    playMedley,
    get paintId() { return paintId; },
    // Whether a car is being tried on in the pit, and whether the chosen one has all the pictures it wears.
    get choosing() { return choosing; },
    get painted() { return !isOwnBody(paintId) || ownBodies.worn(paintId); },
    // What the direct 3D effect paints its car with: nothing for the filmed car's own picture, the video's own
    // color for `auto`, or the five shades of a chosen paint.
    get shiftPaint() { return shiftPaint; },
    setShiftPaint,
    shiftPaintSettings: () => shiftPaint === 'original' ? {} : { paint: garagePalette(shiftPaint), plain: true },
    rememberCar,
    syncCarTabs,
    dismissShift: editor.dismiss,
    // The paint an edit was saved with, or none for an edit that never chose one.
    restorePaint(id) {
      paintId = knownGaragePaint(id);
      wear();
    },
    // A movie is drawn frame by frame, and does not wait for the pictures of a car.
    readyPaints: () => Promise.all([...[paintId, shiftPaint].filter(isOwnBody).map(id => ownBodies.ready(id)), viewer.displayReady?.().catch(error => console.warn('The stand could not be set:', error))]),
    // The checkbox for the video's own picture, which is one of the paints here.
    changeOriginal(enabled) {
      choosePaint(enabled ? 'original' : 'auto');
      return rememberCar();
    },
  };
}
