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
  const degrees = track.driftReading?.angle ?? null;
  if (!sample || sample.t !== track.lastAnalyzedAt) return [0, degrees];
  const position = sample.zoomValid || sample.trackingValid;
  return [position ? 2 : 1, sample.trackingValid && Number.isFinite(sample.drift) ? sample.drift : degrees];
}

function trackingVectors(track, crop, includeRectangle = false) {
  const sample = track?.samples.at(-1);
  const rectangle = includeRectangle ? sample?.detectedRectangle : null;
  if (!sample || sample.t !== track.lastAnalyzedAt ||
      (!sample.frontValid && !sample.travelValid && !rectangle)) return null;
  const zoom = crop?.zoom ?? 1;
  const cropX = crop?.x ?? 0, cropY = crop?.y ?? 0;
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
  plot.strokeStyle = '#345f5d';
  plot.lineWidth = 2;
  let detectionIndex = 0;
  let angleIndex = 0;
  let plottedMax;
  let previousAngle = null;
  return (maxAngle, pendingAngleIndex, finished = false) => {
    const limit = frames.length - (finished ? 0 : 1);
    for (; detectionIndex < limit; detectionIndex++) {
      const { t, reading: [state] } = frames[detectionIndex];
      const x = t / duration * width;
      const end = (frames[detectionIndex + 1]?.t ?? duration) / duration * width;
      bar.fillStyle = detectionColors[state];
      bar.fillRect(x, 0, end - x, detection.height);
    }
    if (maxAngle !== plottedMax) {
      // Earlier angles need new vertical coordinates when the scale grows.
      plottedMax = maxAngle;
      angleIndex = 0;
      previousAngle = null;
      plot.clearRect(0, 0, width, angle.height);
      plot.fillStyle = '#c4b8a4';
      plot.fillRect(0, middle, width, 1);
      plot.fillStyle = '#345f5d';
    }
    plot.beginPath();
    for (; angleIndex < Math.min(limit, pendingAngleIndex); angleIndex++) {
      const { t, reading: [, degrees] } = frames[angleIndex];
      if (degrees !== null && Math.abs(degrees) <= maxAngle) {
        const x = t / duration * width;
        const y = middle - degrees / maxAngle * (middle - 3);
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

function createTrackingReadout(section, duration) {
  const trackingTime = section.querySelector('.trackingTime');
  const trackingValue = section.querySelector('.trackingValue');
  return (time, reading, maxAngle) => {
    const label = `ドリフト角（−${maxAngle}°〜+${maxAngle}°）`;
    section.classList.toggle('has-tracking-cursor', time !== null);
    if (time === null) {
      trackingTime.textContent = label;
      trackingValue.textContent = '';
      return;
    }
    section.style.setProperty('--tracking-cursor', `${time / duration * 100}%`);
    trackingTime.textContent = `${formatTimelineTime(time)}　${label}`;
    const [state, degrees] = reading ?? [0, null];
    const rounded = degrees === null ? null : Math.round(degrees);
    const angle = rounded === null ? '—' : `${rounded > 0 ? '+' : ''}${rounded}°`;
    trackingValue.textContent = `${detectionLabels[state]}　角度 ${angle}`;
  };
}

function createCameraTimeline(section, duration, followZoom) {
  const bar = section.querySelector('.cameraTimelineBar');
  const detail = section.querySelector('.cameraTimelineDetail');
  section.querySelector('.cameraTimelineDuration').textContent = formatTimelineTime(duration);
  let current = null;
  let lastTime = -Infinity;
  let nextPaintAt = 0;
  const shots = [];
  const trackingFrames = [];
  let maxAngle = 1;
  let previousAngleObservation = null;
  let pendingAngleIndex = Infinity;
  let showTracking;
  let paintTracking;
  let nextTrackingAt = 0;

  function prepareTracking() {
    if (paintTracking) return;
    const trackingPanel = section.querySelector('.trackingTimeline');
    trackingPanel.hidden = false;
    paintTracking = createTrackingPlots(trackingPanel.querySelector('.trackingCar'), trackingFrames, duration);
    showTracking = createTrackingReadout(section, duration);
  }

  function paint({ t: start, zoom, label, element }, end) {
    element.style.width = `${(end - start) / duration * 100}%`;
    const magnification = zoom.toFixed(2).replace(/0$/, '');
    element.title = `${formatTimelineTime(start)}〜${formatTimelineTime(end)}　${label} ${magnification}倍`;
    element.setAttribute('aria-label', element.title);
    detail.textContent = element.title;
  }

  function resolveHeldAngles(nextAngle, observedAt) {
    if (pendingAngleIndex === Infinity) return;
    const previous = previousAngleObservation;
    const span = previous ? observedAt - previous.t : 0;
    const delta = previous && nextAngle !== null ? driftAngleDelta(nextAngle, previous.degrees) : Infinity;
    const join = span > 0 && span <= driftAngleGapSeconds && Math.abs(delta) <= 16 + 180 * span;
    for (let index = pendingAngleIndex; index < trackingFrames.length; index++) {
      const frame = trackingFrames[index];
      frame.reading[1] = join
        ? driftAngleDelta(previous.degrees + Math.min(1, (frame.t - previous.t) / span) * delta, 0)
        : null;
    }
    pendingAngleIndex = Infinity;
  }

  return {
    record(time, crop, track) {
      if (time <= lastTime || time >= duration) return;
      lastTime = time;
      if (track) {
        const reading = trackingReading(track);
        const [, degrees] = reading;
        const observedAt = track.lastAnalyzedAt;
        const held = track.driftReading?.held;
        if (held) pendingAngleIndex = Math.min(pendingAngleIndex, trackingFrames.length);
        else resolveHeldAngles(degrees, observedAt);
        trackingFrames.push({ t: time, reading, directions: trackingVectors(track, crop) });
        const previous = previousAngleObservation;
        if (!held && observedAt !== previous?.t) {
          // Require support from a neighboring observation before rescaling for a new peak.
          // Repeating one decoded frame cannot confirm a spike.
          if (degrees !== null && previous && observedAt - previous.t <= .18 &&
              Math.abs(degrees - previous.degrees) <= 30) {
            maxAngle = Math.max(maxAngle, Math.ceil(Math.max(Math.abs(degrees), Math.abs(previous.degrees))));
          }
          previousAngleObservation = degrees === null ? null : { t: observedAt, degrees };
        }
      }
      if (track && time >= nextTrackingAt) {
        prepareTracking();
        paintTracking(maxAngle, pendingAngleIndex);
        showTracking(time, trackingFrames.at(-1).reading, maxAngle);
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
      current = { t: start, zoom, label, element };
      shots.push(current);
      bar.append(element);
      paint(current, time);
      nextPaintAt = time + .2;
    },

    finish() {
      if (current) paint(current, duration);
      if (!trackingFrames.length) return;
      prepareTracking();
      resolveHeldAngles(null, duration);
      paintTracking(maxAngle, pendingAngleIndex, true);
      const { t, reading } = trackingFrames.at(-1);
      showTracking(t, reading, maxAngle);
    },

    mountReplay(container, paintDirections, setDirectionsVisible) {
      if (!shots.length) return null;
      const replay = section.cloneNode(true);
      replay.removeAttribute('id');
      replay.hidden = false;
      replay.open = false;
      replay.ontoggle = () => setDirectionsVisible?.(replay.open);
      const replayDetail = replay.querySelector('.cameraTimelineDetail');
      const trackingPanel = replay.querySelector('.trackingTimeline');
      const showReplayTracking = createTrackingReadout(replay, duration);
      if (trackingFrames.length) {
        createTrackingPlots(trackingPanel.querySelector('.trackingCar'), trackingFrames, duration)(maxAngle, Infinity, true);
      }
      container.replaceChildren(replay);
      return (time, directionsOnly = false) => {
        const driving = time >= 0 && time < duration;
        const frame = driving ? trackingFrames[sampleIndexAtOrBefore(trackingFrames, time)] : null;
        if (replay.open) paintDirections?.(frame?.directions);
        if (directionsOnly) return;
        if (!driving) {
          replayDetail.textContent = time < 0 ? '開始演出' : '終了演出';
          showReplayTracking(null, null, maxAngle);
          return;
        }
        const shot = shots[sampleIndexAtOrBefore(shots, time)];
        replayDetail.textContent = shot.element.title;
        showReplayTracking(time, frame?.reading, maxAngle);
      };
    },
  };
}
