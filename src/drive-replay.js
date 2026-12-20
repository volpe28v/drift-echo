function createDriveReplayViewer({ panel, canvas, onboard, chase, orbitButton, watchButton, spots, broadcastSpot, sofaSpot, walkSpot, trackCar,
  orbitHelp, seats, driverSeat, roadSeat, wheelSeat, rearSeat, tandemSeat,
  original, corrected, rotationComparison, play, seek, timeLabel, carSize, carSizeValue, carType, realColor, realColorStatus, carLights, backdropChoice,
  status, video, driveStart, chaseCar, getOut, sound = null }) {
  const views = { chase, onboard, orbit: orbitButton, watch: watchButton };
  const spotButtons = { broadcast: broadcastSpot, sofa: sofaSpot, walk: walkSpot };
  const seatButtons = { onboard: driverSeat, road: roadSeat, wheel: wheelSeat, rear: rearSeat, tandem: tandemSeat };
  const headingModes = { before: original, points: corrected };
  let stage = { full: false, turned: false };
  let loadCourse, course, context, frame, renderedAt, playLabel, background, floor, backdrop, car, smokeSettings, smoke;
  let sizeChosen = false;
  let readLivery, livery;
  let view = 'chase', seat = 'onboard', orbit, pointer, headingMode = 'points';
  // Where the rider has turned to look, relative to the seat. It swings back once released.
  const look = { yaw: 0, pitch: 0 };
  let returning = false, relaxedAt;
  let spot = 'broadcast', shots, walk, stick, steppedAt;
  const keys = new Set();
  const isWalking = () => view === 'watch' && spot === 'walk';
  const isChased = () => Boolean(chaseCar?.checked);
  // In the car and on the sofa the head swings back once let go. On foot it stays where it was turned.
  const isSeated = () => view === 'onboard' || (view === 'watch' && spot === 'sofa');
  const isPlaying = () => !video.paused && !video.ended;
  const driveTime = () => Math.max(0, Math.min(course.duration, shownTime() - driveStart()));

  // A busy phone shows the video late while its clock runs on. Follow the picture, so that both stay together,
  // and fall back to the clock when no pictures are reported, as when the video is scrolled out of sight.
  let videoFrame, shown, paintedAt;
  const isShownFresh = now => shown !== undefined && now - shown.at < 250;
  function shownTime() {
    return isPlaying() && !video.seeking && isShownFresh(performance.now()) ? shown.time : video.currentTime;
  }
  function watchVideoFrames() {
    if (videoFrame !== undefined || !video.requestVideoFrameCallback) return;
    videoFrame = video.requestVideoFrameCallback((_now, { mediaTime }) => {
      videoFrame = undefined;
      shown = { time: mediaTime, at: performance.now(), painted: false };
      if (panel.open && isPlaying()) watchVideoFrames();
    });
  }
  // While playing, draw once for each picture of the video and never more than about 30 times a second.
  function isWaitingForVideo(now) {
    return isPlaying() && (now - paintedAt < 28 || (isShownFresh(performance.now()) && shown.painted));
  }

  // Draw no more pixels than the page can show. Beyond two per point the difference is lost in the motion.
  function fitCanvas() {
    const visible = canvas.clientWidth;
    if (!visible) return;
    const width = Math.min(1280, Math.max(480, Math.ceil(visible * Math.min(2, devicePixelRatio || 1) / 16) * 16));
    // Filling the screen, the picture takes the shape of the screen.
    const shape = stage.full && canvas.clientHeight ? Math.max(.3, Math.min(1, canvas.clientHeight / visible)) : 9 / 16;
    const height = Math.round(width * shape);
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    paint(true);
  }

  // Where a touch lies on the picture, and how far it moved along it, also while the picture is shown on its side.
  function touchAt(event) {
    const { left, top, right, width, height } = canvas.getBoundingClientRect();
    return stage.turned
      ? { x: event.clientY - top, y: right - event.clientX, width: height, height: width }
      : { x: event.clientX - left, y: event.clientY - top, width, height };
  }
  const movedBy = (event, from) => stage.turned
    ? [event.clientY - from.y, from.x - event.clientX] : [event.clientX - from.x, event.clientY - from.y];

  function watchFrom(time) {
    const room = backdrop?.room ?? replayRoomAround(course);
    if (spot === 'sofa') return replaySofaAt(course, time, room, look);
    if (spot === 'walk') return (walk ??= createReplayWalker(course, room, time, carScaleFor(course))).view(time, carScaleFor(course), isChased());
    return replayBroadcastAt(course, shots ??= planReplayShots(course), time, room);
  }

  function walkingPush() {
    const pressed = (...names) => names.some(name => keys.has(name)) ? 1 : 0;
    return [pressed('arrowup', 'w') - pressed('arrowdown', 's') + (stick ? -stick.dy : 0),
      pressed('arrowright', 'd') - pressed('arrowleft', 'a') + (stick ? stick.dx : 0)];
  }

  function stepWalk(now) {
    const elapsed = Number.isFinite(now - steppedAt) ? Math.max(0, Math.min(.05, (now - steppedAt) / 1000)) : 1 / 60;
    steppedAt = now;
    if (!walk) return;
    walk.step(elapsed, walkingPush(), driveTime(), isChased());
    renderedAt = undefined;
    if (walk.walker.touched) climbIn(walk.walker.touched);
  }

  // A person who walks into a car rides in it, and steps out beside it again.
  function climbIn(name) {
    walk.walker.touched = null;
    setView('onboard');
    selectSeat(name);
  }

  function climbOut() {
    if (!course || view !== 'onboard') return;
    const time = driveTime(), scale = carScaleFor(course);
    walk ??= createReplayWalker(course, backdrop?.room ?? replayRoomAround(course), time, scale);
    walk.leave(seat === 'tandem' ? replayChaserAt(course, time, scale) : replayPoseAt(course, time), scale);
    // Turn to the car at once, even while the video is paused.
    walk.step(1, [0, 0], time, isChased());
    spot = 'walk';
    for (const [name, button] of Object.entries(spotButtons)) button.setAttribute('aria-pressed', String(name === spot));
    setView('watch');
    showTracking();
    paint(true);
  }

  // The stick shows where to put the thumb, and how far it is pushed.
  function paintStick() {
    const scale = canvas.width / (canvas.clientWidth || canvas.getBoundingClientRect().width || canvas.width), radius = 34 * scale;
    const x = 56 * scale, y = canvas.height - 50 * scale;
    context.save();
    context.lineWidth = 1.5 * scale;
    context.strokeStyle = 'rgba(255, 255, 255, .55)';
    context.fillStyle = 'rgba(20, 20, 20, .22)';
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    context.fillStyle = 'rgba(255, 255, 255, .7)';
    context.beginPath();
    context.arc(x + (stick?.dx ?? 0) * radius, y + (stick?.dy ?? 0) * radius, radius * .38, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function paint(force = false) {
    if (!panel.open || !course || !context) return;
    const time = shownTime();
    seek.value = String(time);
    const label = formatTimelineTime(time);
    if (timeLabel.textContent !== label) timeLabel.textContent = label;

    const trackTime = Math.max(0, Math.min(course.duration, time - driveStart()));
    const visibleCourse = headingMode === 'before' ? { ...course, points: course.before } : course;
    if (!force && renderedAt === trackTime) return;
    renderedAt = trackTime;
    if (shown) shown.painted = true;
    const inside = draw(context, visibleCourse, trackTime);
    sound?.(inside);
    if (isWalking()) paintStick();
    const inDrive = time >= driveStart() && time <= driveStart() + course.duration;
    const message = inDrive && replayPoseAt(course, trackTime).gap ? 'replayMissingPosition' : '';
    if (status.dataset.message !== message) {
      status.dataset.message = message;
      setUiText(status, message);
    }
  }

  // Draws the moment and tells whether it is seen from a camera on the car.
  function draw(target, shownCourse, trackTime) {
    const placed = view === 'watch' ? watchFrom(trackTime) : null;
    // A broadcast also cuts to a camera on the car, which is drawn as that seat.
    const shownView = placed ? placed.view ?? 'placed' : view === 'onboard' ? seat : view;
    drawDriveReplay(target, shownCourse, trackTime, shownView, {
      orbit: placed?.view ? undefined : placed ?? orbit, look: placed?.view ? null : look,
      floor, backdrop, car, smoke, carScale: Number(carSize.value) / 100, lights: carLights.checked, chased: isChased(),
    });
    return view === 'onboard' || Boolean(placed?.view);
  }

  // Dragging reports faster than the video moves on, so leave the drawing to the next picture while it plays.
  function refresh() {
    if (isPlaying()) renderedAt = undefined;
    else paint(true);
  }

  function stopDrawing() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    if (videoFrame !== undefined) video.cancelVideoFrameCallback(videoFrame);
    frame = videoFrame = shown = paintedAt = undefined;
  }

  function faceForward() {
    look.yaw = look.pitch = 0;
    returning = false;
    relaxedAt = undefined;
  }

  function relaxLook(now) {
    if (!returning) return;
    const elapsed = Number.isFinite(now - relaxedAt) ? Math.max(0, Math.min(.05, (now - relaxedAt) / 1000)) : 1 / 60;
    relaxedAt = now;
    const keep = Math.exp(-elapsed / .22);
    look.yaw *= keep;
    look.pitch *= keep;
    if (Math.hypot(look.yaw, look.pitch) < .004) faceForward();
    renderedAt = undefined;
  }

  function releaseLook() {
    if (!isSeated() || !(look.yaw || look.pitch)) return;
    returning = true;
    relaxedAt = undefined;
    sync();
  }

  function tick(now) {
    if (isWaitingForVideo(now)) {
      frame = requestAnimationFrame(tick);
      return;
    }
    frame = undefined;
    paintedAt = now;
    relaxLook(now);
    if (isWalking()) stepWalk(now);
    sync();
  }

  function sync() {
    if (!panel.open || !course || !context) return;
    const knownDuration = Number.isFinite(video.duration) && video.duration > 0;
    seek.disabled = !knownDuration;
    if (knownDuration && Number(seek.max) !== video.duration) seek.max = String(video.duration);
    const playing = isPlaying();
    if (playing) watchVideoFrames();
    const label = playing ? 'replayPause' : 'replayPlay';
    if (label !== playLabel) {
      setUiText(play, label);
      playLabel = label;
    }
    paint();
    const moving = playing || returning || (isWalking() && walkingPush().some(Boolean));
    if (moving && frame === undefined) frame = requestAnimationFrame(tick);
    if (!moving) {
      stopDrawing();
      steppedAt = undefined;
    }
  }

  function setView(next) {
    if (next === 'orbit' && !orbit && course) {
      const pose = replayPoseAt(course, video.currentTime - driveStart());
      orbit = { yaw: pose.heading - .7, pitch: .47 };
    }
    pointer = undefined;
    faceForward();
    view = next;
    for (const [name, button] of Object.entries(views)) button.setAttribute('aria-pressed', String(name === view));
    const turnable = view === 'orbit' || isSeated() || isWalking();
    seats.hidden = view !== 'onboard';
    spots.hidden = view !== 'watch';
    trackCar.hidden = !isWalking();
    stick = undefined;
    keys.clear();
    orbitHelp.hidden = !turnable;
    setUiText(orbitHelp, isWalking() ? 'replayWalkHelp' : isSeated() ? 'replayLookHelp' : 'replayOrbitHelp');
    canvas.tabIndex = turnable ? 0 : -1;
    canvas.classList.toggle('orbitCamera', turnable);
    if (turnable) canvas.setAttribute('aria-describedby', orbitHelp.id);
    else canvas.removeAttribute('aria-describedby');
    paint(true);
  }

  function selectSeat(next) {
    seat = next;
    faceForward();
    for (const [name, button] of Object.entries(seatButtons)) button.setAttribute('aria-pressed', String(name === seat));
    paint(true);
  }

  function selectSpot(next) {
    spot = next;
    for (const [name, button] of Object.entries(spotButtons)) button.setAttribute('aria-pressed', String(name === spot));
    setView(view);
  }

  function showTracking() {
    trackCar.setAttribute('aria-pressed', String(walk?.walker.tracking ?? true));
  }

  function selectHeading(mode) {
    headingMode = mode;
    for (const [name, button] of Object.entries(headingModes)) button.setAttribute('aria-pressed', String(name === mode));
    paint(true);
  }

  function rotate(dx, dy) {
    if (isWalking()) {
      walk?.turn(dx, dy);
      showTracking();
      refresh();
      return;
    }
    if (isSeated()) {
      returning = false;
      look.yaw = Math.max(-2.9, Math.min(2.9, look.yaw + dx));
      look.pitch = Math.max(-.35, Math.min(.75, look.pitch - dy));
      refresh();
      return;
    }
    orbit.yaw += dx;
    orbit.pitch = Math.max(.12, Math.min(1.42, orbit.pitch + dy));
    refresh();
  }

  // Where a garage cannot be drawn, the colors of the video surround the course instead.
  function buildBackdrop() {
    backdrop?.dispose?.();
    backdrop = floor && (createReplayGarage(course, backdropChoice.value) ?? createReplayBackdrop(background));
  }
  function showBackdrop() {
    if (!floor) return;
    buildBackdrop();
    paint(true);
  }
  function setBackdrop(name) {
    const known = name === 'video' || Object.hasOwn(replayGarageStyles, name) ? name : 'loft';
    if (backdropChoice.value === known) return;
    backdropChoice.value = known;
    showBackdrop();
  }

  const carModel = () => replayCarTypes[carType.value] ?? replayCarModel;

  function showCarType() {
    if (!car) return;
    car.dispose();
    car = createReplayCar(carModel());
    // The colors were fitted to the outline of the previous shape.
    livery = undefined;
    realColor.disabled = !car;
    setUiText(realColorStatus, '');
    paint(true);
    applyLivery();
  }
  function setCarType(name) {
    const known = Object.hasOwn(replayCarTypes, name) ? name : 'sedan';
    if (carType.value === known) return;
    carType.value = known;
    showCarType();
  }

  // Read the colors only once someone asks for them, since that seeks through the source again.
  async function applyLivery() {
    const painted = car;
    if (!painted) return;
    painted.setLivery(realColor.checked && livery?.image ? livery.image : null);
    paint(true);
    if (!realColor.checked) {
      setUiText(realColorStatus, '');
      return;
    }
    if (!livery) {
      const reading = livery = { image: undefined };
      setUiText(realColorStatus, 'replayReadingColor');
      try {
        reading.image = await readLivery?.(carModel()) ?? null;
      } catch (error) {
        if (livery === reading) console.warn('Could not read the car colors:', error);
        reading.image = null;
      }
      if (livery === reading && car === painted) applyLivery();
      return;
    }
    setUiText(realColorStatus, livery.image === undefined ? 'replayReadingColor' : livery.image ? '' : 'replayNoColor');
  }

  panel.ontoggle = () => {
    if (!panel.open) {
      // The replay's sound has nothing to show for it once the picture is put away.
      video.pause();
      stopDrawing();
      sound?.(false);
      pointer = undefined;
      return;
    }
    if (!loadCourse) return;
    if (course === undefined) course = loadCourse();
    context ??= canvas.getContext('2d');
    const available = Boolean(course && context);
    rotationComparison.hidden = !available || !course.before;
    if (available && floor === undefined) {
      floor = createReplayFloor(course, background);
      buildBackdrop();
    }
    if (available && !car) car = createReplayCar(carModel());
    if (available && smokeSettings && !smoke) smoke = createReplaySmoke(course, smokeSettings);
    if (available) setUiText(corrected, 'replayAfterReference');
    canvas.hidden = !available;
    play.disabled = !available;
    carSize.disabled = !available;
    carType.disabled = realColor.disabled = carLights.disabled = !available || !car;
    backdropChoice.disabled = !available || !floor;
    for (const button of [...Object.values(views), ...Object.values(seatButtons), ...Object.values(spotButtons), trackCar, ...(getOut ? [getOut] : [])]) {
      button.disabled = !available;
    }
    if (!available) {
      seek.disabled = true;
      setUiText(status, 'replayUnavailable');
      return;
    }
    if (!sizeChosen) setCarSize(null);
    fitCanvas();
    sync();
    applyLivery();
  };

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(fitCanvas).observe(canvas);

  for (const [name, button] of Object.entries(views)) button.onclick = () => setView(name);
  for (const [name, button] of Object.entries(seatButtons)) button.onclick = () => selectSeat(name);
  if (chaseCar) chaseCar.onchange = () => paint(true);
  if (getOut) getOut.onclick = climbOut;
  for (const [name, button] of Object.entries(spotButtons)) button.onclick = () => selectSpot(name);
  trackCar.onclick = () => {
    if (!walk) return;
    walk.walker.tracking = !walk.walker.tracking;
    // Face the car at once, even while the video is paused.
    if (walk.walker.tracking) walk.step(1, [0, 0], driveTime());
    showTracking();
    paint(true);
  };
  for (const [name, button] of Object.entries(headingModes)) button.onclick = () => selectHeading(name);
  play.onclick = async () => {
    if (!course || !context) return;
    if (status.dataset.message === 'replayPlayFailed') paint(true);
    if (!video.paused && !video.ended) {
      video.pause();
    } else {
      const activeCourse = course;
      try {
        await video.play();
      } catch {
        if (course === activeCourse) {
          status.dataset.message = 'replayPlayFailed';
          setUiText(status, 'replayPlayFailed');
        }
      }
    }
    sync();
  };
  seek.oninput = () => {
    if (!course || !Number.isFinite(video.duration)) return;
    video.currentTime = Number(seek.value);
    sync();
  };
  function updateCarSize() {
    bindUiText(carSizeValue, () => {
      const label = sizeChosen ? `${carSize.value}%` : uiText('replayAutoCarSize', carSize.value);
      carSizeValue.textContent = label;
      carSize.setAttribute('aria-valuetext', label);
    });
    paint(true);
  }
  carSize.oninput = () => {
    sizeChosen = true;
    updateCarSize();
  };
  function carScaleFor(drive) {
    return sizeChosen ? Number(carSize.value) / 100 : drive?.carScale ?? 1;
  }
  // Without a size the user chose, follow the one measured in the video.
  function setCarSize(percent) {
    sizeChosen = percent >= 50 && percent <= 150;
    carSize.value = String(sizeChosen ? percent : Math.round(carScaleFor(course) * 100));
    updateCarSize();
  }
  setCarSize(null);
  function setRealColor(chosen) {
    realColor.checked = chosen;
    applyLivery();
  }
  const isTurnable = () => isSeated() || isWalking() || (view === 'orbit' && orbit);
  canvas.onpointerdown = event => {
    if (!isTurnable() || event.button !== 0) return;
    if (isWalking() && !stick) {
      const { x, y, width, height } = touchAt(event);
      // One thumb walks from the lower left while the other looks around.
      if (x < Math.min(width * .42, 150) && y > height * .4) {
        stick = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 };
        canvas.setPointerCapture(event.pointerId);
        paint(true);
        return;
      }
    }
    if (pointer) return;
    returning = false;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  };
  canvas.onpointermove = event => {
    if (stick?.id === event.pointerId) {
      const [alongX, alongY] = movedBy(event, stick);
      const dx = alongX / 34, dy = alongY / 34, size = Math.max(1, Math.hypot(dx, dy));
      stick.dx = dx / size;
      stick.dy = dy / size;
      sync();
      return;
    }
    if (pointer?.id !== event.pointerId) return;
    const [dx, dy] = movedBy(event, pointer);
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    // Every view turns the way the finger goes, as in a game.
    rotate(dx * .012, dy * .012);
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = event => {
    if (stick?.id === event.pointerId) {
      stick = undefined;
      paint(true);
      return;
    }
    if (pointer?.id !== event.pointerId) return;
    pointer = undefined;
    releaseLook();
  };
  canvas.onkeydown = event => {
    if (!isTurnable()) return;
    const key = event.key.toLowerCase();
    if (isWalking()) {
      if (!['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key) || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      keys.add(key);
      sync();
      return;
    }
    const arrows = { ArrowLeft: [-.14, 0], ArrowRight: [.14, 0], ArrowUp: [0, .12], ArrowDown: [0, -.12] };
    if (!arrows[event.key]) return;
    event.preventDefault();
    rotate(...arrows[event.key]);
  };
  canvas.onkeyup = event => {
    keys.delete(event.key.toLowerCase());
    if (event.key.startsWith('Arrow') && !pointer) releaseLook();
  };
  canvas.onblur = () => {
    keys.clear();
    if (!pointer) releaseLook();
  };

  return {
    get duration() { return course?.duration ?? 0; },
    // Draws a moment of the drive, as it is shown now, onto another canvas to make a video of it.
    // Null without a drive, or else whether the moment is seen from a camera on the car.
    drawTo(target, trackTime) {
      if (!course) return null;
      return { inside: draw(target, headingMode === 'before' ? { ...course, points: course.before } : course,
        Math.max(0, Math.min(course.duration, trackTime))) };
    },
    // Called when the picture starts or stops filling the screen, or is turned on its side there.
    fit(shown) {
      stage = shown;
      fitCanvas();
    },
    setCourse(load, sourceBackground, smokeEffect = null, loadLivery = null) {
      stopDrawing();
      sound?.(false);
      floor?.dispose();
      car?.dispose();
      backdrop?.dispose?.();
      floor = backdrop = car = smoke = undefined;
      smokeSettings = smokeEffect;
      readLivery = loadLivery;
      livery = undefined;
      setUiText(realColorStatus, '');
      background = sourceBackground;
      loadCourse = load;
      course = orbit = renderedAt = shots = walk = undefined;
      if (!sizeChosen) setCarSize(null);
      panel.open = false;
      panel.hidden = !load;
      status.dataset.message = '';
      setUiText(status, '');
      rotationComparison.hidden = true;
      selectHeading('points');
      selectSeat('onboard');
      selectSpot('broadcast');
      showTracking();
      setView('chase');
    },
    setCarSize,
    setCarType,
    showCarType,
    setRealColor,
    setBackdrop,
    showBackdrop,
    setLights(chosen) {
      carLights.checked = chosen;
      paint(true);
    },
    showLights: () => paint(true),
    showLivery: applyLivery,
    carScaleFor,
    isCarSizeChosen: () => sizeChosen,
    sync,
  };
}
