function formatTimelineTime(seconds) {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const withinMinute = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${minutes}:${withinMinute}`;
}

function createCameraTimeline(section, duration, followZoom, selectTime) {
  const bar = section.querySelector('.cameraTimelineBar');
  const detail = section.querySelector('.cameraTimelineDetail');
  section.querySelector('.cameraTimelineDuration').textContent = formatTimelineTime(duration);
  let current = null;
  let inspected = null;
  let lastTime = -Infinity;
  let nextPaintAt = 0;

  function show(segment) {
    detail.textContent = segment.button.title;
  }

  function paint(segment, end) {
    const { start, zoom, label, button } = segment;
    segment.end = end;
    button.style.width = `${(end - start) / duration * 100}%`;
    const magnification = zoom.toFixed(2).replace(/0$/, '');
    button.title = `${formatTimelineTime(start)}〜${formatTimelineTime(end)}　${label} ${magnification}倍`;
    button.setAttribute('aria-label', button.title);
    if (!inspected || inspected === segment) show(segment);
  }

  return {
    record(time, crop) {
      if (time <= lastTime || time >= duration) return;
      lastTime = time;
      const zoom = crop?.zoom ?? 1;
      if (current && current.zoom === zoom) {
        if (time >= nextPaintAt) {
          paint(current, time);
          nextPaintAt = time + .2;
        }
        return;
      }

      if (current) paint(current, time);
      const start = current ? time : 0;
      const kind = zoom === 1 ? 'wide' : zoom === followZoom ? 'follow' : 'close';
      const label = { wide: '全景', follow: '追従', close: '寄り' }[kind];
      const button = section.ownerDocument.createElement('button');
      button.type = 'button';
      button.className = `cameraTimelineSegment ${kind}`;
      button.style.left = `${start / duration * 100}%`;
      const segment = current = { start, zoom, label, button };
      button.onfocus = () => { inspected = segment; show(segment); };
      button.onclick = () => {
        inspected = segment;
        show(segment);
        selectTime?.((segment.start + segment.end) / 2);
      };
      bar.append(button);
      paint(current, time);
      nextPaintAt = time + .2;
    },

    finish() {
      if (current) paint(current, duration);
    },
  };
}
