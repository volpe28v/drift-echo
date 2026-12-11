function formatTimelineTime(seconds) {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const withinMinute = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${minutes}:${withinMinute}`;
}

const detectionLabels = ['未検出', '車体のみ', '位置あり'];
const detectionColors = ['#e4dccd', '#a0773e', '#517a79'];

function trackingReading(track) {
  const sample = track.samples.at(-1);
  if (!sample || sample.t !== track.lastAnalyzedAt) return [0, null];
  const position = sample.zoomValid || sample.trackingValid;
  return [position ? 2 : 1, sample.trackingValid && Number.isFinite(sample.drift) ? sample.drift : null];
}

function trackingVectors(track, crop) {
  const sample = track?.samples.at(-1);
  if (!sample || sample.t !== track.lastAnalyzedAt ||
      (!sample.frontValid && !sample.travelValid && !sample.detectedRectangle)) return null;
  const zoom = crop?.zoom ?? 1;
  const cropX = crop?.x ?? 0, cropY = crop?.y ?? 0;
  const rectangle = sample.detectedRectangle;
  return {
    x: (sample.x - cropX) * zoom,
    y: (sample.y - cropY) * zoom,
    length: (sample.apparentLength ?? track.shape.length) * zoom,
    front: sample.frontValid ? sample.heading : null,
    travel: sample.travelValid ? sample.travel : null,
    rectangle: rectangle?.corners ? {
      corners: rectangle.corners.map(point => ({ x: (point.x - cropX) * zoom, y: (point.y - cropY) * zoom })),
      orientationCandidate: rectangle.orientationCandidate,
    } : rectangle ? {
      x: (rectangle.x - cropX) * zoom,
      y: (rectangle.y - cropY) * zoom,
      length: rectangle.length * zoom,
      breadth: rectangle.breadth * zoom,
      heading: rectangle.heading,
      orientationCandidate: rectangle.orientationCandidate ?? (rectangle.apparentLength !== undefined),
    } : null,
  };
}

function createTrackingPlots(row, frames, duration) {
  const detection = row.querySelector('.detectionPlot');
  const angle = row.querySelector('.anglePlot');
  const width = 1440;
  detection.width = angle.width = width;
  detection.height = 10;
  angle.height = 58;
  const bar = detection.getContext('2d');
  const plot = angle.getContext('2d');
  const middle = angle.height / 2;
  bar.fillStyle = detectionColors[0];
  bar.fillRect(0, 0, width, detection.height);
  plot.fillStyle = '#c4b8a4';
  plot.fillRect(0, middle, width, 1);
  plot.strokeStyle = plot.fillStyle = '#345f5d';
  plot.lineWidth = 2;
  let index = 0;
  let previousAngle = null;
  return (finished = false) => {
    plot.beginPath();
    const limit = frames.length - (finished ? 0 : 1);
    for (; index < limit; index++) {
      const { t, reading: [state, degrees] } = frames[index];
      const x = t / duration * width;
      const end = (frames[index + 1]?.t ?? duration) / duration * width;
      bar.fillStyle = detectionColors[state];
      bar.fillRect(x, 0, end - x, detection.height);
      if (degrees !== null) {
        const y = middle - degrees / 180 * (middle - 3);
        if (previousAngle && Math.abs(degrees - previousAngle.degrees) <= 180) {
          plot.moveTo(previousAngle.x, previousAngle.y);
          plot.lineTo(x, y);
        } else {
          plot.fillRect(x, y, 2, 2);
        }
        previousAngle = { x, y, degrees };
      } else {
        previousAngle = null;
      }
    }
    plot.stroke();
  };
}

function createCameraTimeline(section, duration, followZoom) {
  const bar = section.querySelector('.cameraTimelineBar');
  const detail = section.querySelector('.cameraTimelineDetail');
  section.querySelector('.cameraTimelineDuration').textContent = formatTimelineTime(duration);
  let current = null;
  let lastTime = -Infinity;
  let nextPaintAt = 0;
  const trackingFrames = [];
  let trackingValue;
  let trackingPanel;
  let paintTracking;
  let nextTrackingAt = 0;

  function prepareTracking() {
    if (paintTracking) return;
    trackingPanel = section.querySelector('.trackingTimeline');
    const row = trackingPanel.querySelector('.trackingCar');
    trackingValue = row.querySelector('.trackingValue');
    trackingPanel.hidden = false;
    paintTracking = createTrackingPlots(row, trackingFrames, duration);
  }

  function showTracking(time) {
    section.classList.toggle('has-tracking-cursor', true);
    section.style.setProperty('--tracking-cursor', `${time / duration * 100}%`);
    trackingPanel.querySelector('.trackingTime').textContent = `${formatTimelineTime(time)}　ドリフト角（−180°〜+180°）`;
    const [state, degrees] = trackingFrames.at(-1).reading;
    const rounded = degrees === null ? null : Math.round(degrees);
    const angle = rounded === null ? '—' : `${rounded > 0 ? '+' : ''}${rounded}°`;
    trackingValue.textContent = `${detectionLabels[state]}　角度 ${angle}`;
  }

  function paint({ start, zoom, label, element }, end) {
    element.style.width = `${(end - start) / duration * 100}%`;
    const magnification = zoom.toFixed(2).replace(/0$/, '');
    element.title = `${formatTimelineTime(start)}〜${formatTimelineTime(end)}　${label} ${magnification}倍`;
    element.setAttribute('aria-label', element.title);
    detail.textContent = element.title;
  }

  return {
    record(time, crop, track) {
      if (time <= lastTime || time >= duration) return;
      lastTime = time;
      if (track) trackingFrames.push({ t: time, reading: trackingReading(track) });
      if (track && time >= nextTrackingAt) {
        prepareTracking();
        paintTracking();
        showTracking(time);
        nextTrackingAt = time + .2;
      }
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
      const element = section.ownerDocument.createElement('div');
      element.className = `cameraTimelineSegment ${kind}`;
      element.setAttribute('role', 'img');
      element.style.left = `${start / duration * 100}%`;
      current = { start, zoom, label, element };
      bar.append(element);
      paint(current, time);
      nextPaintAt = time + .2;
    },

    finish() {
      if (current) paint(current, duration);
      if (!trackingFrames.length) return;
      prepareTracking();
      paintTracking(true);
      showTracking(trackingFrames.at(-1).t);
    },
  };
}
