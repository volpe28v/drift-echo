// Where every movie of the garage is made. A tab chooses the kind: the footage turning into 3D and back, or 3D alone.
// Then come the 3D cameras, as many as wanted: one is a single take, and each one more is a cut to it.
// The movie is watched here first, made with the one button, and saved from `done`.
// A local media clock decodes only the frame on screen. No encoder or frame
// history is allocated until the user explicitly starts the export.
function createShiftEditor({stage, node, button, viewer, close, exportMovie, sizeInput, backdropInput, floorInput = null}) {
  const root = node('section', stage, 'shiftEditor');
  root.hidden = true;
  const screen = node('div', root, 'shiftScreen');
  const video = node('video', screen, '');
  video.hidden = true;
  video.playsInline = true;
  video.loop = true;
  const canvas = node('canvas', screen, '');
  const ctx = canvas.getContext('2d', {alpha:false});
  const note = node('span', screen, 'shiftNote');
  // While a movie is made the screen is a viewfinder: the frame being shot, the camera it is on, and how far it is.
  const slate = node('div', screen, 'shiftSlate');
  slate.hidden = true;
  node('span', slate, 'shiftRec').textContent = 'REC';
  const code = node('output', slate, 'shiftCode');
  const camera = node('span', slate, 'shiftCam');
  const count = node('strong', slate, 'shiftCount');
  const reel = node('div', slate, 'shiftReel');
  const fill = node('i', reel, '');
  const controls = node('div', root, 'shiftControls');
  const header = node('div', controls, 'shiftRow');
  button(header, '', 'shiftBack', () => leave(true));
  const make = button(header, 'shiftExport', 'shiftMake', async () => {
    const settings = { ...options(), compare: false };
    // The movie is made from the footage too. Give up this copy of it until then: a phone has room for one.
    const at = video.currentTime;
    video.pause();
    busy(true);
    video.removeAttribute('src');
    video.load();
    // The reel is marked where the movie cuts from one camera to the next.
    const marks = [];
    for (let i = 0, was; i <= 200; i++) {
      const shot = viewer.shiftShot(viewer.duration * i / 200, cameras.length, footage());
      if (i && shot !== was) marks.push(i / 2);
      was = shot;
    }
    reel.style?.setProperty('--cuts', marks.length ? `linear-gradient(90deg, ${marks.map(mark =>
      `#0000 ${mark - .4}%, #fff ${mark - .4}% ${mark + .4}%, #0000 ${mark + .4}%`).join(', ')})` : 'none');
    note.hidden = true;
    slate.hidden = false;
    shownAt = 0;
    cut = undefined;
    shoot({});
    try {
      await exportMovie(settings, shoot);
    } finally {
      busy(false);
      slate.hidden = true;
      if (!root.hidden) {
        video.src = source;
        video.load();
        video.currentTime = at;
      }
    }
  });
  const tabs = node('div', controls, 'shiftRow shiftTabs');
  // 3D alone comes first and is the kind a studio opens on.
  const kinds = { solid: 'shiftKindSolid', shift: 'shiftKindShift' };
  for (const [name, key] of Object.entries(kinds)) {
    kinds[name] = button(tabs, '', key, () => {
      if (kind === name) return;
      kind = name;
      comparing = false;
      arrange();
      refresh();
    });
  }
  const done = node('div', controls, 'shiftDone');
  // 3D alone runs in the garage, which can be changed from here. It is the garage's own choice, kept with the edit.
  const sceneLine = node('label', controls, 'shiftRow shiftScene');
  node('span', sceneLine, '', 'shiftScene');
  const scene = node('select', sceneLine, '');
  // The same places as the garage offers, by the same names.
  for (const place of backdropInput.options ?? []) node('option', scene, '', place.dataset.i18n).value = place.value;
  scene.onchange = () => {
    backdropInput.value = scene.value;
    backdropInput.onchange?.({ target: backdropInput });
    followGarageSmoke();
    arrange();
    refresh();
  };
  // Between the footage the 3D keeps the floor that was filmed, or goes to one of those places and comes back. Which place
  // that is, is the garage's choice as well: only one of them is built at a time. Whether it goes is this movie's own, and is
  // said here alone: where the garage has gone to another place since, the movie stays on the filmed floor.
  const placeLine = node('label', controls, 'shiftRow shiftScene');
  node('span', placeLine, '', 'shiftPlace');
  const place = node('select', placeLine, '');
  node('option', place, '', 'shiftPlaceFilmed').value = 'video';
  for (const { value, dataset } of backdropInput.options ?? []) if (value !== 'video') node('option', place, '', dataset.i18n).value = value;
  place.onchange = () => {
    picked = place.value === 'video' ? null : place.value;
    if (picked && backdropInput.value !== place.value) {
      backdropInput.value = place.value;
      backdropInput.onchange?.({ target: backdropInput });
      followGarageSmoke();
    }
    arrange();
    comparing = false;
    // On the footage nothing of the place is seen: a still movie goes to where it is.
    if (picked && video.paused && viewer.shiftShot(time(), cameras.length, true) < 0) inspect(0);
    else refresh();
  };
  // So is what lies on the floor of a garage. Another place has a ground of its own.
  const floorLine = node('label', controls, 'shiftRow shiftScene');
  node('span', floorLine, '', 'replayFloor');
  const floor = node('select', floorLine, '');
  for (const choice of floorInput?.options ?? []) node('option', floor, '', choice.dataset.i18n).value = choice.value;
  floor.onchange = () => {
    floorInput.value = floor.value;
    floorInput.onchange?.({ target: floorInput });
    refresh();
  };
  const transport = node('div', root, 'shiftTransport');
  const play = button(transport, '', 'replayPlay', toggle);
  const seek = node('input', transport, '');
  seek.type = 'range'; seek.min = 0; seek.step = .01;
  bindUiText(seek, () => seek.setAttribute('aria-label', uiText('garageTime')));
  const clock = node('output', transport, '');
  const sizeLine = node('div', controls, 'shiftRow');
  // The 3D car laid over the footage from the footage's own camera. It keeps playing, to show how the two cars move.
  const compare = button(sizeLine, '', 'shiftCompare', () => {
    comparing = !comparing;
    if (comparing && video.paused && time() < .05) jump(viewer.shiftTime(1, 3, true));
    refresh();
  });
  const percent = node('output', sizeLine, '');
  const size = node('input', controls, 'shiftSize');
  size.type = 'range'; size.min = 50; size.max = 150; size.step = 1;
  bindUiText(size, () => size.setAttribute('aria-label', uiText('replayCarSize')));
  const row = node('div', controls, 'shiftRow');
  // The smoke of the tires: white, the dust of a rally, or none.
  const smoke = node('select', row, 'shiftSmoke');
  bindUiText(smoke, () => smoke.setAttribute('aria-label', uiText('smoke')));
  for (const [name, key] of [['white', 'whiteSmoke'], ['dust', 'shiftSmokeRally'], ['none', 'shiftSmokeNone']]) node('option', smoke, '', key).value = name;
  smoke.onchange = () => { smoky = smoke.value; smokePicked = true; refresh(); };
  button(row, '', 'shiftReset', () => { size.value = sizeInput.value; refresh(); });
  node('strong', controls, '', 'shiftCameras');
  // A line for each camera there can be. The ones not in use are kept out of sight.
  const limit = 6;
  const outside = { orbit:'shiftOrbit', tour:'shiftTour', monitor:'shiftMonitor', sofa:'replaySofa', analysis:'shiftAnalysis' };
  const lines = Array.from({ length: limit }, (_, i) => {
    const line = node('div', controls, 'shiftShot');
    const number = button(line, '', null, () => inspect(i));
    number.textContent = String(i + 1);
    const menu = node('select', line, '');
    bindUiText(menu, () => menu.setAttribute('aria-label', uiText('shiftCameraNumber', i + 1)));
    for (const [title, names] of [['shiftOutside', outside], ['replayOnboard', replayShiftSeats]]) {
      const group = node('optgroup', menu, '');
      bindUiText(group, () => { group.label = uiText(title); });
      for (const [name, label] of Object.entries(names)) {
        node('option', group, '', label).value = name;
      }
    }
    menu.onchange = () => {
      cameras[i] = menu.value;
      // As with a camera that is added: a movie that is playing plays on, and a still one goes to the shot.
      if (video.paused) inspect(i);
      else refresh();
    };
    const remove = button(line, 'shiftRemove', null, () => {
      cameras.splice(i, 1);
      arrange();
      refresh();
    });
    remove.textContent = '×';
    bindUiText(remove, () => remove.setAttribute('aria-label', uiText('shiftRemoveCamera')));
    return { line, menu, remove };
  });
  const add = button(controls, 'shiftAdd', 'shiftAddCamera', () => {
    cameras.push('orbit');
    arrange();
    // A movie that is playing plays on, and comes to the new camera in its turn. A still one goes to it.
    if (video.paused) inspect(cameras.length - 1);
    else refresh();
  });
  // With two cameras or more, the eye can fly from each to the next where it would cut.
  const glideLine = node('label', controls, 'shiftGlide');
  const glide = node('input', glideLine, '');
  glide.type = 'checkbox';
  node('span', glideLine, '', 'shiftGlide');
  glide.onchange = () => { gliding = glide.checked; refresh(); };
  node('p', controls, 'shiftHint', 'shiftCamerasHint');
  let source, offset, comparing, smoky, garageSmoke, frame, last, resume, voice, engine = null, heard = null, kind = 'solid', making = false, gliding = false, picked = null, smokePicked = false, cameras = ['orbit'];
  // While a movie is made the picture rests on its last frame, and nothing here can be changed.
  function busy(on) {
    making = on;
    for (const control of [make, play, seek, size, compare, smoke, add, glide, scene, place, floor, ...Object.values(kinds),
      ...lines.flatMap(({ menu, remove }) => [menu, remove])]) control.disabled = on;
  }
  const footage = () => kind === 'shift';
  const goes = () => picked !== null && picked === backdropInput.value;
  let shownAt = 0, cut;
  // Called for each frame of the movie as it is made. The screen follows at a pace that leaves the making its time.
  function shoot({ picture, time: at = 0, done: part = 0 }) {
    const now = Date.now();
    if (part < 1 && now - shownAt < 66) return;
    shownAt = now;
    if (picture) ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const shot = part >= 1 ? -2 : viewer.shiftShot(at, cameras.length, footage());
    if (shot !== cut) {
      cut = shot;
      // Each cut flashes the viewfinder.
      slate.dataset.cut = slate.dataset.cut === '1' ? '0' : '1';
      camera.textContent = shot === -2 ? uiText('shiftFinishing') : shot < 0 ? uiText('shiftFootage')
        : `CAM ${shot + 1} · ${uiText({ ...outside, ...replayShiftSeats }[cameras[shot]]).split(/[（(]/)[0].trim()}`;
    }
    count.textContent = String(Math.floor(part * 100));
    code.textContent = formatTimelineTime(at);
    fill.style?.setProperty('--done', String(part));
  }
  // The picture has the shape of the movie that will be made: the footage's own, or a wide one for 3D alone.
  function arrange() {
    for (const [name, tab] of Object.entries(kinds)) tab.setAttribute('aria-pressed', String(kind === name));
    // Laying the 3D car over the footage needs the footage.
    compare.hidden = !footage();
    sceneLine.hidden = footage();
    scene.value = backdropInput.value;
    placeLine.hidden = !footage();
    if (!goes()) picked = null;
    place.value = picked ?? 'video';
    floorLine.hidden = (footage() && !goes()) || !floorInput?.options || !Object.hasOwn(replayGarageStyles, backdropInput.value);
    if (!floorLine.hidden) floor.value = floorInput.value;
    lines.forEach(({ line, menu, remove }, i) => {
      line.hidden = i >= cameras.length;
      if (i < cameras.length) menu.value = cameras[i];
      remove.hidden = cameras.length < 2;
    });
    add.hidden = cameras.length >= limit;
    glideLine.hidden = cameras.length < 2;
    glide.checked = gliding;
    const factor = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
    const [width, height] = footage() ? [Math.round(video.videoWidth * factor), Math.round(video.videoHeight * factor)] : [768, 432];
    if (!(width > 0 && height > 0) || (canvas.width === width && canvas.height === height)) return;
    canvas.width = width;
    canvas.height = height;
    // In the page the picture is given a place of that shape.
    screen.style?.setProperty('--shape', String(width / height));
  }
  const time = () => Math.max(0, Math.min(viewer.duration, video.currentTime - offset));
  // The smoke the garage shows is the one a movie starts with, and the one it takes when the place is changed:
  // dust on a track of earth. What is chosen here after that is kept.
  function followGarageSmoke() {
    const shown = viewer.smokeKind ?? 'white';
    if (shown === garageSmoke) return;
    smoky = garageSmoke = shown;
    smokePicked = false;
  }
  // The dust that came with a track of earth belongs to it. The floor that was filmed before it keeps white smoke, unless
  // dust is asked for here.
  const smokeNow = () => footage() && goes() && !smokePicked && smoky === 'dust' && replayLaidPlaces[backdropInput.value]?.dusty ? 'white' : smoky;
  // Between the footage, every camera keeps the floor the video filmed, or the place it goes to. Alone, the 3D is in the garage.
  const options = () => ({ scale: Number(size.value)/100, smoke: smokeNow() !== 'none' && smokeNow(), compare: comparing && footage(),
    cameras: [...cameras], ...(gliding && cameras.length > 1 ? { glide: true } : {}), footage: footage(), surroundings: footage() ? 'video' : undefined,
    ...(footage() && goes() ? { place: true } : {}) });

  function refresh() {
    if (root.hidden) return;
    compare.setAttribute('aria-pressed', String(Boolean(comparing)));
    smoke.value = smokeNow();
    percent.textContent = size.value + '%';
    const at = time();
    seek.value = at;
    clock.textContent = formatTimelineTime(at);
    const shot = comparing ? -1 : viewer.shiftShot(at, cameras.length, footage());
    lines.forEach(({ line }, i) => line.classList.toggle('current', i === shot));
    if (making || video.readyState < 2 || video.seeking) return;
    const settings = options();
    const result = viewer.drawShiftTo(ctx, at, video, settings);
    const message = result?.gap && footage() ? 'replayMissingPosition' : settings.compare ? 'shiftMatching' : null;
    note.hidden = !message;
    if (message && note.dataset.key !== message) { note.dataset.key = message; setUiText(note, message); }
    last = at;
  }
  function tick() {
    if (root.hidden || video.paused) return;
    if (Math.abs(time() - last) >= .028) refresh();
    if (!video.seeking) hum();
    frame = requestAnimationFrame(tick);
  }
  function jump(at) {
    video.currentTime = offset + at;
    refresh();
  }
  function inspect(i) {
    comparing = false;
    video.pause();
    jump(viewer.shiftTime(i, cameras.length, footage()));
  }
  // The engine of the garage is made anew where its place is changed, here as well, and the one before is gone at once. The
  // footage's own sound is heard until then, as in the garage. A phone lets a sound start by itself only where it was started
  // by a tap before: the one there is takes up what is made, and the first is made in a tap alone.
  function listen(tapped) {
    const url = voice() ?? null;
    if (url === heard || (url && !engine && !tapped)) return;
    heard = url;
    misses = 0;
    engine?.pause();
    video.muted = Boolean(url);
    if (!url) return;
    engine ??= Object.assign(new Audio(), { loop: true });
    engine.src = url;
  }
  // The engine of the garage, where there is one, is heard in place of the footage's own sound and keeps to its time.
  // Finding a place in a sound takes a phone a while, and nothing is heard meanwhile. It is left to get there, is sent ahead
  // by what it came late before, and each miss allows it more: one that is sent again at once would never be heard.
  let lead = 0, misses = 0;
  function hum(tapped = false) {
    listen(tapped);
    if (!heard) return;
    if (!engine.seeking) {
      // Both go round, and one may have done so before the other: the end is next to the start. A sound that is not read yet
      // has no length, is no number of seconds late, and is not sent anywhere.
      const round = engine.duration, apart = video.currentTime - engine.currentTime, late = apart - Math.round(apart / round) * round;
      if (Math.abs(late) > .08 * 2 ** misses) {
        if (misses) lead = Math.max(0, Math.min(1, lead + late));
        misses++;
        engine.currentTime = (video.currentTime + lead) % round;
      }
    }
    if (engine.paused) engine.play().catch(() => {});
  }
  function toggle() {
    if (!video.paused) return video.pause();
    refresh();
    misses = 0;
    hum(true);
    video.play().catch(() => { if (!root.hidden) { note.hidden=false; setUiText(note,'replayPlayFailed'); } });
  }
  video.onloadedmetadata = arrange;
  video.onloadeddata = refresh;
  // Going round again is a seek as well.
  video.onseeked = () => { misses = 0; refresh(); };
  video.onerror = () => { if (!root.hidden) { note.hidden = false; setUiText(note,'replayShiftFailedAt',`preview / ${video.error?.code ?? '?'} ${video.error?.message ?? ''}`.trim()); } };
  video.onplay = () => { setUiText(play,'replayPause'); cancelAnimationFrame(frame); tick(); };
  video.onpause = () => { engine?.pause(); setUiText(play,'replayPlay'); cancelAnimationFrame(frame); refresh(); };
  seek.oninput = () => { video.pause(); jump(Number(seek.value)); };
  size.oninput = () => {
    if (footage() && !comparing && viewer.shiftShot(time(), cameras.length, true) < 0) {
      video.pause();
      comparing = true;
    }
    refresh();
  };
  function leave(restore) {
    if (root.hidden) return;
    root.hidden = true;
    cancelAnimationFrame(frame);
    video.pause();
    engine?.pause();
    engine = heard = null;
    video.removeAttribute('src');
    video.load();
    canvas.width = canvas.height = 0;
    close(restore && resume);
  }
  return {
    dismiss: () => leave(false),
    // Where the button to save the movie and the word on how it is going are shown while this is open.
    done,
    // `filmed` tells whether `url` is the footage. A drive shown without its video has its sound alone to keep the
    // time by, and only the movie of 3D alone can be made of it.
    // `sound` tells the engine to hear with it now, or null for the sound it has.
    open(url, start, playing, filmed = true, sound = () => null) {
      if (!url || !viewer.duration) return;
      if (url !== source) {
        source = url;
        size.value = sizeInput.value;
        smoky = garageSmoke = undefined;
        cameras = ['orbit'];
        gliding = false;
        picked = null;
      }
      followGarageSmoke();
      tabs.hidden = !filmed;
      if (!filmed) kind = 'solid';
      offset = start;
      resume = playing;
      comparing = false;
      last = -1;
      seek.max = viewer.duration;
      root.hidden = false;
      busy(false);
      arrange();
      note.hidden = true;
      delete note.dataset.key;
      voice = sound;
      video.muted = false;
      video.src = url;
      video.load();
      refresh();
      play.focus({preventScroll:true});
      toggle();
    },
  };
}
