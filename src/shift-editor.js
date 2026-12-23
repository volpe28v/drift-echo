// A local media clock decodes only the frame on screen. No encoder or frame
// history is allocated until the user explicitly starts the export.
function createShiftEditor({stage, node, button, viewer, close, exportMovie, sizeInput}) {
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
  const controls = node('div', root, 'shiftControls');
  const header = node('div', controls, 'shiftRow');
  button(header, '', 'shiftBack', () => leave(true));
  button(header, 'shiftExport', 'shiftMake', () => {
    const settings = options();
    settings.compare = false;
    leave(false);
    exportMovie(settings);
  });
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
    if (comparing && video.paused && time() < .05) jump(viewer.shiftTime(1));
    refresh();
  });
  const percent = node('output', sizeLine, '');
  const size = node('input', controls, 'shiftSize');
  size.type = 'range'; size.min = 50; size.max = 150; size.step = 1;
  bindUiText(size, () => size.setAttribute('aria-label', uiText('replayCarSize')));
  const row = node('div', controls, 'shiftRow');
  const smoke = button(row, '', 'shiftSmoke', () => { smoky = !smoky; refresh(); });
  button(row, '', 'shiftReset', () => { size.value = sizeInput.value; refresh(); });
  node('strong', controls, '', 'shiftCameras');
  const menus = ['shiftFirst','shiftMiddle','shiftLast'].map((key, i) => {
    const line = node('div', controls, 'shiftShot');
    button(line, '', key, () => inspect(i));
    const menu = node('select', line, '');
    bindUiText(menu, () => menu.setAttribute('aria-label', uiText(key)));
    const outside = { orbit:'shiftOrbit', monitor:'shiftMonitor', drone:'replayDrone', chase:'shiftChase' };
    for (const [title, cameras] of [['shiftOutside', outside], ['replayOnboard', replayShiftSeats]]) {
      const group = node('optgroup', menu, '');
      bindUiText(group, () => { group.label = uiText(title); });
      for (const [name, label] of Object.entries(cameras)) {
        node('option', group, '', label).value = name;
      }
    }
    menu.onchange = () => inspect(i);
    return menu;
  });
  let source, offset, comparing, smoky, frame, last, resume;
  const time = () => Math.max(0, Math.min(viewer.duration, video.currentTime - offset));
  const options = () => ({ scale: Number(size.value)/100, smoke: smoky, compare: comparing,
    cameras: menus.map(menu => menu.value) });

  function refresh() {
    if (root.hidden) return;
    compare.setAttribute('aria-pressed', String(Boolean(comparing)));
    smoke.setAttribute('aria-pressed', String(Boolean(smoky)));
    percent.textContent = size.value + '%';
    const at = time();
    seek.value = at;
    clock.textContent = formatTimelineTime(at);
    const shot = comparing ? -1 : viewer.shiftShot(at);
    menus.forEach((menu, i) => menu.parentElement.classList.toggle('current', i === shot));
    if (video.readyState < 2 || video.seeking) return;
    const result = viewer.drawShiftTo(ctx, at, video, options());
    const message = result?.gap ? 'replayMissingPosition' : comparing ? 'shiftMatching' : null;
    note.hidden = !message;
    if (message && note.dataset.key !== message) { note.dataset.key = message; setUiText(note, message); }
    last = at;
  }
  function tick() {
    if (root.hidden || video.paused) return;
    if (Math.abs(time() - last) >= .028) refresh();
    frame = requestAnimationFrame(tick);
  }
  function jump(at) {
    video.currentTime = offset + at;
    refresh();
  }
  function inspect(i) {
    comparing = false;
    video.pause();
    jump(viewer.shiftTime(i));
  }
  function toggle() {
    if (!video.paused) return video.pause();
    refresh();
    video.play().catch(() => { if (!root.hidden) { note.hidden=false; setUiText(note,'replayPlayFailed'); } });
  }
  video.onloadedmetadata = () => {
    const factor = Math.min(1, 768 / Math.max(video.videoWidth,video.videoHeight));
    canvas.width = Math.round(video.videoWidth*factor);
    canvas.height = Math.round(video.videoHeight*factor);
    // In the page the picture is given a place of the footage's own shape.
    screen.style.setProperty('--shape', String(canvas.width / canvas.height));
  };
  video.onloadeddata = video.onseeked = refresh;
  video.onerror = () => { if (!root.hidden) { note.hidden = false; setUiText(note,'replayShiftFailed'); } };
  video.onplay = () => { setUiText(play,'replayPause'); cancelAnimationFrame(frame); tick(); };
  video.onpause = () => { setUiText(play,'replayPlay'); cancelAnimationFrame(frame); refresh(); };
  seek.oninput = () => { video.pause(); jump(Number(seek.value)); };
  size.oninput = () => {
    if (!comparing && viewer.shiftShot(time()) < 0) {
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
    video.removeAttribute('src');
    video.load();
    canvas.width = canvas.height = 0;
    close(restore && resume);
  }
  return {
    dismiss: () => leave(false),
    open(url, start, playing) {
      if (!url || !viewer.duration) return;
      if (url !== source) {
        source = url;
        size.value = sizeInput.value;
        smoky = true;
        menus.forEach(menu => menu.value = 'orbit');
      }
      offset = start;
      resume = playing;
      comparing = false;
      last = -1;
      seek.max = viewer.duration;
      root.hidden = false;
      note.hidden = true;
      delete note.dataset.key;
      video.src = url;
      video.load();
      refresh();
      play.focus({preventScroll:true});
      toggle();
    },
  };
}
