// The replay fills the screen when asked to. A phone held upright shows it on its side, so turning the phone gives the
// wide picture even where the browser can neither go full screen nor turn the page itself, as on an iPhone.
// Otherwise the garage shows it in the page, in whatever shape the page gives it, once told to `stay` there.
function createReplayFullscreen({ stage, button, viewer, page = window, sheet = document }) {
  const { screen } = page;
  let open = false, staying = false;
  let scrollX, scrollY;

  function guardGesture(event) {
    // Keep tray scrolling and slight finger movement on buttons native.
    if (event.touches.length === 1 && event.target.closest?.('.garageTray, .gFloat, .garageSetup, .shiftEditor, .medleyBar')) return;
    if (event.cancelable) event.preventDefault();
  }

  function arrange() {
    if (!open) {
      if (staying) viewer.fit({ full: true, turned: false });
      return;
    }
    const upright = page.innerHeight > page.innerWidth;
    // A window on a desk is simply filled, however narrow it is.
    const turned = upright && Boolean(page.matchMedia?.('(pointer: coarse)').matches);
    stage.classList.toggle('replayTurned', turned);
    viewer.fit({ full: true, turned });
  }

  function show(full) {
    if (open === full) return;
    if (full) {
      scrollX = page.scrollX;
      scrollY = page.scrollY;
      sheet.documentElement.style.setProperty('--garage-page-top', `${-scrollY}px`);
      stage.addEventListener('touchmove', guardGesture, { passive: false, capture: true });
    }
    open = full;
    stage.classList.toggle('replayFull', full);
    sheet.documentElement.classList.toggle('replayFullOpen', full);
    setUiText(button, full ? 'replayFullExit' : 'replayFull');
    // Whoever lays buttons around the picture is told, to lay them again.
    api.changed?.(full);
    if (full) return arrange();
    stage.removeEventListener('touchmove', guardGesture, true);
    sheet.documentElement.style.removeProperty('--garage-page-top');
    stage.classList.remove('replayTurned');
    viewer.fit({ full: staying, turned: false });
    page.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
  }

  async function enter() {
    show(true);
    try {
      await stage.requestFullscreen?.();
      // Where the page can be turned, the picture does not need to be.
      await screen?.orientation?.lock?.('landscape');
    } catch {
      // Filling the window, already done above, is what is left.
    }
    arrange();
  }

  function leave() {
    if (!open) return;
    show(false);
    screen?.orientation?.unlock?.();
    if (sheet.fullscreenElement === stage) sheet.exitFullscreen?.().catch?.(() => {});
  }

  button.onclick = () => open ? leave() : enter();
  page.addEventListener('resize', arrange);
  sheet.addEventListener('fullscreenchange', () => {
    if (open && stage.requestFullscreen && sheet.fullscreenElement !== stage) leave();
    else arrange();
  });
  sheet.addEventListener('keydown', event => {
    if (open && event.key === 'Escape') leave();
  });
  setUiText(button, 'replayFull');
  const api = {
    enter, leave,
    get open() { return open; },
    // The garage is open in the page, or was closed: the picture is live there, and takes the shape of its place.
    stay(on) {
      staying = on;
      if (!open) viewer.fit({ full: on, turned: false });
    },
  };
  return api;
}
