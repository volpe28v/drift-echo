// Making a 3D car wear somebody's own: five photos are asked for one by one, each taken to the outline of the car and
// laid under it by hand, and the finished car is looked at from all around before it is kept.
// Where the page gets no camera the photos are chosen instead, which is offered next to it anyway.

// How the photo of a side is first laid: a live picture fills the screen, and a chosen photo has its car about as wide as the outline.
function layCarCapture(photo, screen, zoom = null) {
  const width = photo.videoWidth || photo.width, height = photo.videoHeight || photo.height;
  if (zoom === null) return { ...carCaptureLaid, size: 1.15 };
  return { ...carCaptureLaid, size: Math.max(screen.width, screen.height * width / height) * zoom / screen.wide };
}

// The part of the live picture around what is on the screen, and how it lies: taking a photo moves nothing under the outline.
function cutCarCapture(video, screen, laid) {
  const share = laid.size * screen.wide / video.videoWidth, most = 2048;
  const width = Math.min(video.videoWidth, screen.width * 1.4 / share), height = Math.min(video.videoHeight, screen.height * 1.4 / share);
  const fit = Math.min(1, most / Math.max(width, height));
  return { from: [(video.videoWidth - width) / 2, (video.videoHeight - height) / 2, width, height],
    width: Math.round(width * fit), height: Math.round(height * fit), laid: { ...laid, size: laid.size * width / video.videoWidth } };
}

function createCaptureScreen({ viewer, sheet = document }) {
  let dialog, ui, resolveStart = null, model, setting, views, light, at, mode, photo, laid, stream = null, asking = 0, frame = null, dressing = null, returning = false;
  let zoom = 2, turn = 0, turnedAt, dirty = false, busy = false, base = null, up = false;
  const guides = new Map();

  function node(tag, parent, name, key) {
    const element = sheet.createElement(tag);
    element.className = name;
    if (key) setUiText(element, key);
    parent.append(element);
    return element;
  }
  function button(parent, name, key, run) {
    const made = node('button', parent, name, key);
    made.type = 'button';
    made.onclick = run;
    return made;
  }
  function slider(parent, key, least, most, step, run) {
    const label = node('label', parent, 'captureSlider');
    node('span', label, '', key);
    const input = node('input', label, '');
    Object.assign(input, { type: 'range', min: least, max: most, step });
    input.oninput = () => run(Number(input.value));
    return Object.assign(input, { label });
  }

  function build() {
    dialog = node('dialog', sheet.body, 'captureScreen');
    dialog.setAttribute('aria-labelledby', 'captureTitle');
    dialog.addEventListener('cancel', event => { event.preventDefault(); leave(); });
    const head = node('header', dialog, 'captureHead');
    const title = node('h2', head, '');
    title.id = 'captureTitle';
    const step = node('span', head, 'captureStep');
    const close = button(head, 'captureClose', 'captureClose', leave);
    const place = node('div', dialog, 'capturePlace');
    const canvas = node('canvas', place, 'captureCanvas'), note = node('p', place, 'captureNote');
    note.setAttribute('role', 'status');
    const video = node('video', place, 'captureVideo');
    Object.assign(video, { muted: true, playsInline: true, autoplay: true });
    video.setAttribute('playsinline', '');
    const car = node('canvas', place, 'captureCar');
    Object.assign(car, { width: 760, height: 420 });
    const panel = node('div', dialog, 'capturePanel'), hint = node('p', panel, 'captureHint');

    const taking = node('div', panel, 'captureTaking');
    const zoomed = slider(taking, 'captureZoom', 1, 6, .05, value => { zoom = value; });
    // A car whose headlamps fold away can be photographed with them up as well.
    const lamps = node('div', taking, 'captureLamps');
    lamps.setAttribute('role', 'group');
    node('span', lamps, '', 'captureLamps');
    const poses = [['captureLampsFolded', false], ['captureLampsUp', true]].map(([key, raised]) =>
      Object.assign(button(lamps, '', key, () => choosePose(raised)), { raised }));
    const posed = node('small', lamps, '', 'captureLampsFixed');
    bindUiText(lamps, () => lamps.setAttribute('aria-label', uiText('captureLamps')));
    const shoot = node('div', taking, 'captureButtons');
    const choose = node('label', shoot, 'captureChoose');
    node('span', choose, '', 'captureChoose');
    const file = node('input', choose, '');
    Object.assign(file, { type: 'file', accept: 'image/*' });
    file.onchange = () => {
      const [picked] = file.files;
      file.value = '';
      if (picked) usePhoto(picked);
    };
    const shutter = button(shoot, 'captureShutter', null, take);
    bindUiText(shutter, () => shutter.setAttribute('aria-label', uiText('captureTake')));
    const skip = button(shoot, '', 'captureSkip', () => next());

    const fitting = node('div', panel, 'captureFitting');
    const size = slider(fitting, 'captureSize', -1.6, 2.5, .01, value => { laid = { ...laid, size: Math.exp(value) }; paint(); });
    const lean = slider(fitting, 'captureLean', -20, 20, .2, value => { laid = { ...laid, turn: laid.quarter * Math.PI / 2 + value * Math.PI / 180 }; paint(); });
    const stretch = slider(fitting, 'captureStretch', .6, 1.6, .01, value => { laid = { ...laid, stretch: value }; paint(); });
    const fit = node('div', fitting, 'captureButtons');
    button(fit, '', 'captureAgain', () => show('guide'));
    button(fit, '', 'captureQuarter', () => {
      laid = { ...laid, turn: laid.turn + Math.PI / 2 };
      paint();
      showFit();
    });
    button(fit, 'captureGo', 'captureFits', keepPhoto);

    const finishing = node('div', panel, 'captureFinishing');
    const shots = node('div', finishing, 'captureShots');
    const bright = slider(finishing, 'captureLight', .6, 1.8, .05, value => { light = value; });
    bright.onchange = () => dress();
    const named = node('label', finishing, 'captureName');
    node('span', named, '', 'captureName');
    const name = node('input', named, '');
    Object.assign(name, { type: 'text', maxLength: 20, autocomplete: 'off' });
    const save = button(finishing, 'captureGo', 'captureSave', keepCar);
    ui = { title, step, close, place, canvas, note, video, car, hint, taking, lamps, poses, posed, zoomed, shutter, skip, fitting, size, lean, stretch, finishing, shots, bright, name, save };

    // One finger moves the photo, two also turn it and change its size.
    const fingers = new Map();
    const points = () => {
      const box = canvas.getBoundingClientRect();
      return [...fingers.values()].slice(0, 2).map(([x, y]) => [x - box.left - box.width / 2, y - box.top - box.height / 2]);
    };
    canvas.onpointerdown = event => {
      if (mode !== 'fit') return;
      canvas.setPointerCapture(event.pointerId);
      fingers.set(event.pointerId, [event.clientX, event.clientY]);
    };
    canvas.onpointermove = event => {
      if (mode !== 'fit' || !fingers.has(event.pointerId)) return;
      const before = points();
      fingers.set(event.pointerId, [event.clientX, event.clientY]);
      laid = moveCarCapturePhoto(laid, before, points(), screenOf().wide);
      paint();
      showFit();
    };
    canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = event => fingers.delete(event.pointerId);
    canvas.addEventListener('wheel', event => {
      if (mode === 'finish') return;
      event.preventDefault();
      const by = Math.exp(-event.deltaY * .0015);
      if (mode === 'guide') {
        zoom = Math.max(1, Math.min(6, zoom * by));
        zoomed.value = zoom;
      } else {
        laid = { ...laid, size: Math.max(.2, Math.min(12, laid.size * by)) };
        paint();
        showFit();
      }
    }, { passive: false });
    // The finished car turns by itself until it is turned by hand.
    let held = null;
    car.onpointerdown = event => {
      held = event.clientX;
      car.setPointerCapture(event.pointerId);
    };
    car.onpointermove = event => {
      if (held === null) return;
      turn += (event.clientX - held) * .012;
      held = event.clientX;
      turnedAt = null;
    };
    car.onpointerup = car.onpointercancel = () => { held = null; };
    // Hidden, the page has no use for the camera, and a phone may take it away.
    sheet.addEventListener('visibilitychange', () => {
      if (!dialog.open || mode !== 'guide') return;
      if (sheet.hidden) dropCamera();
      else openCamera();
    });
  }

  // The canvas in the pixels of the page, and how wide the outline is on it.
  function screenOf() {
    const width = ui.canvas.clientWidth || 1, height = ui.canvas.clientHeight || 1, { wide, tall } = carCaptureReach(carCaptureNames[at], liveryReachOf(model).up);
    return { width, height, wide: Math.min(width * .9, height * .82 * wide / tall), ratio: tall / wide };
  }

  function guide() {
    const name = carCaptureNames[at];
    if (!guides.has(name)) guides.set(name, drawCarCaptureGuide(model, name, undefined, up));
    return guides.get(name);
  }

  function choosePose(raised) {
    up = raised;
    guides.clear();
    showPose();
  }
  // All photos of a car have to show its headlamps the same way. From the first one on a word stands where the other way was.
  function showPose() {
    const fixed = Object.keys(views).length > 0;
    for (const pose of ui.poses) {
      pose.setAttribute('aria-pressed', String(pose.raised === up));
      pose.disabled = fixed;
      pose.hidden = fixed && pose.raised !== up;
    }
    ui.posed.hidden = !fixed;
  }

  function paint() {
    const { canvas, video } = ui, screen = screenOf(), dense = Math.min(2, globalThis.devicePixelRatio || 1);
    const width = Math.round(screen.width * dense), height = Math.round(screen.height * dense);
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    const c = canvas.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#0b0e11';
    c.fillRect(0, 0, width, height);
    c.setTransform(dense, 0, 0, dense, 0, 0);
    if (mode === 'guide') {
      if (stream && video.videoWidth) drawCarCapturePhoto(c, video, layCarCapture(video, screen, zoom), screen.width / 2, screen.height / 2, screen.wide);
    } else if (photo) drawCarCapturePhoto(c, photo, laid, screen.width / 2, screen.height / 2, screen.wide);
    const tall = screen.wide * screen.ratio;
    c.shadowColor = '#000c';
    c.shadowBlur = 3;
    c.drawImage(guide(), (screen.width - screen.wide) / 2, (screen.height - tall) / 2, screen.wide, tall);
    c.shadowBlur = 0;
  }

  // The car as it was photographed: with its headlamps folded away, unless the outlines had them up.
  const showOwn = turn => viewer.previewCar(ui.car, dressing, turn, 1, false, null, null, true);

  function run(now) {
    frame = null;
    if (!dialog.open) return;
    if (mode === 'guide') paint();
    else if (mode === 'finish' && dressing) {
      if (turnedAt !== null) {
        turn += turnedAt === undefined ? 0 : Math.min(.1, (now - turnedAt) / 1000) * .6;
        turnedAt = now;
      }
      showOwn(turn);
    }
    frame = requestAnimationFrame(run);
  }

  function dropCamera() {
    asking++;
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    if (ui) ui.video.srcObject = null;
  }

  async function openCamera() {
    if (stream) return showShutter();
    const mine = ++asking;
    ui.shutter.disabled = true;
    const devices = globalThis.navigator?.mediaDevices;
    if (!devices?.getUserMedia) return note('captureNoCamera');
    note('captureWaiting');
    try {
      const given = await devices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
      // The step may be over by the time the camera is allowed.
      if (mine !== asking) return given.getTracks().forEach(track => track.stop());
      stream = given;
      given.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (stream !== given) return;
        dropCamera();
        if (mode === 'guide') note('captureNoCamera');
        ui.shutter.disabled = true;
      });
      ui.video.srcObject = given;
      await ui.video.play().catch(() => {});
      if (mine === asking) showShutter();
    } catch (error) {
      if (mine !== asking) return;
      console.warn('No camera for the photos:', error);
      note('captureNoCamera');
    }
  }
  function showShutter() {
    note(null);
    ui.shutter.disabled = false;
  }
  function note(key) {
    ui.note.hidden = !key;
    if (key) setUiText(ui.note, key);
  }

  function take() {
    const { video } = ui;
    if (mode !== 'guide' || !stream || !video.videoWidth) return;
    const screen = screenOf(), cut = cutCarCapture(video, screen, layCarCapture(video, screen, zoom));
    photo = Object.assign(sheet.createElement('canvas'), { width: cut.width, height: cut.height });
    photo.getContext('2d').drawImage(video, ...cut.from, 0, 0, cut.width, cut.height);
    laid = { ...cut.laid, quarter: 0 };
    show('fit');
  }

  async function usePhoto(file) {
    const url = URL.createObjectURL(file), step = at;
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!dialog.open || mode !== 'guide' || at !== step) return;
      const fit = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
      photo = Object.assign(sheet.createElement('canvas'), { width: Math.round(image.naturalWidth * fit), height: Math.round(image.naturalHeight * fit) });
      photo.getContext('2d').drawImage(image, 0, 0, photo.width, photo.height);
      laid = { ...layCarCapture(photo, screenOf()), quarter: 0 };
      show('fit');
    } catch (error) {
      console.warn('The photo could not be read:', error);
      if (dialog.open && mode === 'guide') note('captureUnread');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // The sliders follow what the fingers did.
  function showFit() {
    laid.quarter = Math.round(laid.turn / (Math.PI / 2));
    ui.size.value = Math.log(laid.size);
    ui.lean.value = (laid.turn - laid.quarter * Math.PI / 2) * 180 / Math.PI;
    ui.stretch.value = laid.stretch;
  }

  function keepPhoto() {
    if (mode !== 'fit' || !photo) return;
    views = { ...views, [carCaptureNames[at]]: squareCarCapture(carCaptureNames[at], photo, laid, liveryReachOf(model).up) };
    dirty = true;
    next();
  }

  function dropPhoto() {
    if (photo) photo.width = photo.height = 0;
    photo = null;
  }

  function next() {
    if (returning || at + 1 >= carCaptureNames.length) return show('finish');
    at++;
    show('guide');
  }

  function show(to) {
    mode = to;
    dialog.dataset.mode = to;
    delete ui.close.dataset.sure;
    setUiText(ui.close, 'captureClose');
    ui.taking.hidden = to !== 'guide';
    ui.fitting.hidden = to !== 'fit';
    ui.finishing.hidden = ui.car.hidden = to !== 'finish';
    ui.canvas.hidden = to === 'finish';
    note(null);
    if (to !== 'fit') dropPhoto();
    if (to === 'finish') {
      dropCamera();
      setUiText(ui.title, 'captureDone');
      ui.step.textContent = '';
      showShots();
      dress();
      return;
    }
    const name = carCaptureNames[at];
    setUiText(ui.title, `capture_${name}`);
    ui.step.textContent = `${at + 1} / ${carCaptureNames.length}`;
    if (to === 'guide') {
      setUiText(ui.hint, name === 'top' ? 'captureHintTop' : 'captureHint');
      setUiText(ui.skip, returning ? 'captureBack' : 'captureSkip');
      ui.zoomed.value = zoom;
      showPose();
      openCamera();
    } else {
      setUiText(ui.hint, 'captureFitHint');
      showFit();
    }
    paint();
  }

  // The photos of the finished car, each to be taken again.
  function showShots() {
    ui.shots.replaceChildren();
    carCaptureNames.forEach((name, index) => {
      const shot = button(ui.shots, '', null, () => {
        at = index;
        returning = true;
        show('guide');
      });
      const picture = node('canvas', shot, ''), { wide, tall } = carCaptureReach(name, views[name]?.up);
      Object.assign(picture, { width: 160, height: 80 });
      const across = Math.min(160, 80 * wide / tall), up = across * tall / wide;
      if (views[name]) picture.getContext('2d').drawImage(views[name].image, 80 - across / 2, 40 - up / 2, across, up);
      node('span', shot, '', views[name] ? `captureShort_${name}` : `captureNone_${name}`);
    });
  }

  function dress() {
    dressing = null;
    const any = Object.keys(views).length > 0;
    ui.save.disabled = !any;
    setUiText(ui.hint, any ? 'captureDoneHint' : 'captureNothing');
    if (!any) return ui.car.getContext('2d').clearRect(0, 0, ui.car.width, ui.car.height);
    const shape = { views, light, up: up ? setting.carType : null }, picture = paintOwnBody(shape, model);
    if (!picture) return setUiText(ui.hint, 'captureFailed');
    base = picture.color;
    ownBodies.tryOn({ ...shape, drawn: { picture, model } });
    dressing = garageShades(base, 'own-draft');
  }

  async function keepCar() {
    if (busy || mode !== 'finish' || !dressing) return;
    busy = ui.save.disabled = true;
    try {
      // The card of the car shows it as it stands on its mat.
      showOwn(.5);
      const small = Object.assign(sheet.createElement('canvas'), { width: 190, height: 105 });
      small.getContext('2d').drawImage(ui.car, 0, 0, small.width, small.height);
      const id = await ownBodies.save({ name: ui.name.value.trim(), carType: setting.carType, carKit: setting.carKit, carWing: setting.carWing, ...(model.pods && { lamps: up ? 'up' : 'folded' }), color: base,
        photo: small.toDataURL('image/png'), views, light }, setting.card?.id ?? null);
      finish(id);
    } catch (error) {
      console.warn('Could not keep the car:', error);
      setUiText(ui.hint, 'captureUnsaved');
    } finally {
      busy = false;
      ui.save.disabled = false;
    }
  }

  // Photos that are not kept yet are only let go of when asked twice.
  function leave() {
    if (busy) return;
    if (dirty && !ui.close.dataset.sure) {
      ui.close.dataset.sure = 'true';
      return setUiText(ui.close, 'captureCloseSure');
    }
    finish(null);
  }

  function finish(id) {
    dropCamera();
    dropPhoto();
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    dressing = null;
    views = {};
    guides.clear();
    ownBodies.dropDraft();
    dialog.close();
    const resolve = resolveStart;
    resolveStart = null;
    resolve?.(id);
  }

  return {
    get open() { return resolveStart !== null; },
    // Asks for the photos of a car of this shape, or shows the ones of a kept `card` to change them. Gives the id of the
    // car that was kept, or null.
    start(asked) {
      if (resolveStart) return Promise.resolve(null);
      if (!dialog) build();
      setting = asked;
      model = replayCarOf(asked.carType, asked.carKit, asked.carWing);
      views = { ...asked.views };
      light = asked.light ?? 1;
      at = turn = 0;
      ui.lamps.hidden = !model.pods;
      choosePose(Boolean(model.pods && asked.card && ownLampsOf(asked.card) === 'up'));
      turnedAt = undefined;
      dirty = false;
      returning = Boolean(asked.card);
      ui.bright.value = light;
      ui.name.value = asked.card?.name ?? '';
      bindUiText(ui.name, () => { ui.name.placeholder = uiText('ownBody'); });
      dialog.showModal();
      const made = new Promise(resolve => { resolveStart = resolve; });
      show(asked.card ? 'finish' : 'guide');
      frame = requestAnimationFrame(run);
      return made;
    },
  };
}
