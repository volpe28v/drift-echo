// The medley as it is seen: a layer over the picture of the garage, with the dark between two drives, the name of the drive
// that begins, and three buttons. What is under it cannot be touched meanwhile.
// `show(ride, place, still)` gets a drive ready, `look(place)` goes to another place in it, `cuts(place)` tells when that one cuts by itself, `carName` tells which car it has, and `closed` is told when it is over.
function createMedleyScreen({ stage, node, button, clock, places, show, look, cuts, carName, closed, sheet = document, ...setup }) {
  const layer = node('div', stage, 'medley');
  layer.hidden = true;
  layer.tabIndex = -1;
  layer.setAttribute('role', 'group');
  bindUiText(layer, () => layer.setAttribute('aria-label', uiText('medley')));
  const curtain = node('div', layer, 'medleyCurtain');
  // A tap anywhere calls the buttons. Whoever has the screen read out is told so: nothing else is there to be found.
  const call = button(layer, 'medleyCall', null, () => {});
  bindUiText(call, () => call.setAttribute('aria-label', uiText('medleyControls')));
  call.tabIndex = -1;
  const foot = node('div', layer, 'medleyFoot');
  const title = node('div', foot, 'medleyTitle'), car = node('strong', title, ''), words = node('span', title, '');
  title.setAttribute('role', 'status');
  const bar = node('div', foot, 'medleyBar');
  const hold = button(bar, '', 'replayPause', () => medley.held ? medley.resume() : medley.hold());
  button(bar, '', 'medleyNext', () => medley.next());
  button(bar, '', 'medleyEnd', () => medley.end());

  // The sound goes with the picture. An iPhone leaves its volume to its buttons: there it is heard until the dark is complete.
  let fading;
  function fadeSound(to, ms) {
    const frame = globalThis.requestAnimationFrame;
    if (fading !== undefined) globalThis.cancelAnimationFrame?.(fading);
    fading = undefined;
    if (!frame || !ms) return void (clock.volume = to);
    const from = clock.volume, began = performance.now();
    const step = () => {
      const share = Math.min(1, (performance.now() - began) / ms);
      clock.volume = from + (to - from) * share;
      fading = share < 1 ? frame(step) : undefined;
    };
    step();
  }

  // Nobody touches a phone that is only watched, and it would go to sleep: the clock is a sound and not a video.
  let awake = null, wanted = false;
  async function stayAwake(on) {
    wanted = on;
    if (!on) {
      const lock = awake;
      awake = null;
      return lock?.release().catch(() => {});
    }
    if (awake && !awake.released) return;
    try {
      const lock = await globalThis.navigator?.wakeLock?.request('screen');
      if (!lock) return;
      if (wanted && (!awake || awake.released)) awake = lock;
      else lock.release().catch(() => {});
    } catch {
      // It may be refused, as on a low battery. The medley goes on for as long as the screen does.
    }
  }

  const medley = createMedley({ places, ...setup, stage: {
    show, look, cuts,
    play() {
      stayAwake(true);
      return clock.play();
    },
    pause() {
      stayAwake(false);
      clock.pause();
    },
    clock: () => ({ time: clock.currentTime, duration: clock.duration }),
    curtain(down, ms) {
      curtain.style.setProperty('--fade', `${ms}ms`);
      curtain.dataset.down = String(down);
      fadeSound(down ? 0 : 1, ms);
    },
    title(ride) {
      title.dataset.shown = String(Boolean(ride));
      if (!ride) return;
      bindUiText(car, () => { car.textContent = carName(); });
      bindUiText(words, () => { words.textContent = drivePhotoCaption(ride, uiLanguage); });
    },
    controls(shown, held) {
      setUiText(hold, held ? 'replayPlay' : 'replayPause');
      bar.dataset.shown = layer.dataset.touched = String(shown);
      // A button that goes away would take the keys with it, and is the one in use only until it goes.
      if (!shown && bar.contains(sheet.activeElement)) layer.focus({ preventScroll: true });
      bar.inert = !shown;
    },
    close() {
      layer.hidden = true;
      fadeSound(1, 0);
      closed();
    },
  } });

  // The buttons come with a whole tap, and not as it begins: the finger that calls them would press one of them.
  layer.onclick = () => medley.stir();
  // A finger that slides a little gives no tap, as the page is held still under it. Wherever it is lifted beside the buttons, it
  // calls them, and the tap that would follow is taken back: it would find them there.
  layer.addEventListener('touchend', event => {
    if (bar.contains(event.target)) return;
    if (event.cancelable) event.preventDefault();
    medley.stir();
  }, { passive: false });
  let mouse = '';
  layer.onpointermove = event => {
    if (event.pointerType !== 'mouse') return;
    // A browser also tells of a mouse that lies still, when something changes under it.
    const now = `${event.clientX} ${event.clientY}`, moved = mouse && mouse !== now;
    mouse = now;
    if (moved) medley.stir();
  };
  layer.onkeydown = () => medley.stir();

  for (const [type, told] of Object.entries({
    timeupdate: medley.tick, ended: medley.over, error: medley.broken,
    // Headphones that are pulled out stop the sound, and so do the keys of a keyboard. A page that is hidden is another matter.
    pause: () => { if (clock.paused && !clock.ended && !sheet.hidden) medley.halted(); },
    play: () => { if (!clock.paused) medley.started(); },
    // A sound that was changed for another may be left standing.
    canplay: () => { if (clock.paused && !clock.ended) medley.stalled(); },
  })) clock.addEventListener?.(type, () => told());
  sheet.addEventListener?.('visibilitychange', () => sheet.hidden ? medley.hide() : medley.back());

  return {
    get on() { return medley.on; },
    layer,
    start(rides) {
      layer.hidden = false;
      mouse = '';
      if (!medley.start(rides)) return void (layer.hidden = true);
      layer.focus({ preventScroll: true });
    },
    stop: medley.end,
  };
}
