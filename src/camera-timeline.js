function formatTimelineTime(seconds) {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const withinMinute = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${minutes}:${withinMinute}`;
}

const detectionLabels = ['notTracked', 'bodyOnly', 'positionTracked'];
const detectionColors = ['#e4dccd', '#a0773e', '#517a79'];
const visibleCorrectionDegrees = 5;
const angleChangeColors = { corrected: ['#efd7c9', '#8a4332'], inferred: ['#d3e3dd', '#345f5d'] };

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
      (!sample.frontValid && !sample.travelValid && !sample.correctedDirections && !rectangle)) return null;
  const zoom = crop?.zoom ?? 1;
  const cropX = crop?.x ?? 0, cropY = crop?.y ?? 0;
  return {
    x: (sample.x - cropX) * zoom,
    y: (sample.y - cropY) * zoom,
    length: (sample.apparentLength ?? track.shape.length) * zoom,
    front: sample.frontValid ? sample.heading : null,
    travel: sample.travelValid ? sample.travel : null,
    corrected: sample.correctedDirections,
    compareDirections: track.driftCorrection?.previousAngle !== undefined,
    rectangle: rectangle?.corners ? {
      corners: rectangle.corners.map(point => ({ x: (point.x - cropX) * zoom, y: (point.y - cropY) * zoom })),
      frame: rectangle.frame?.map(point => ({ x: (point.x - cropX) * zoom, y: (point.y - cropY) * zoom })),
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

function createTrackingPlots(row, frames, duration, comparison = null) {
  const detection = row.querySelector('.detectionPlot');
  const angle = row.querySelector('.anglePlot');
  const originalAngle = comparison ? row.querySelector('.rawAnglePlot') : null;
  const width = 1440;
  detection.width = angle.width = width;
  detection.height = 10;
  angle.height = comparison ? 84 : 58;
  if (originalAngle) {
    originalAngle.width = width;
    originalAngle.height = angle.height;
  }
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
  const paintDirections = createDirectionPlots(row, frames, duration, width);
  return (maxAngle, pendingAngleIndex, finished = false) => {
    const limit = frames.length - (finished ? 0 : 1);
    paintDirections(limit);
    for (; detectionIndex < limit; detectionIndex++) {
      const { t, reading: [state] } = frames[detectionIndex];
      const x = t / duration * width;
      const end = (frames[detectionIndex + 1]?.t ?? duration) / duration * width;
      bar.fillStyle = detectionColors[state];
      bar.fillRect(x, 0, end - x, detection.height);
    }
    if (comparison) {
      paintReplayAngles(originalAngle, frames, comparison, duration, maxAngle, 'raw');
      paintReplayAngles(angle, frames, comparison, duration, maxAngle, 'angle');
      return;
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

function createDirectionPlots(row, frames, duration, width) {
  const panel = row.querySelector('.directionPlots');
  panel.hidden = true;
  let frameIndex = 0;
  const plots = [
    ['travel', '.travelDirectionPlot', '#1676d2'],
    ['front', '.frontDirectionPlot', '#de7517'],
  ].map(([key, selector, color]) => {
    const canvas = row.querySelector(selector);
    canvas.width = width;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#c4b8a4';
    ctx.fillRect(0, canvas.height / 2, width, 1);
    const yAt = degrees => canvas.height / 2 - degrees / 180 * (canvas.height / 2 - 3);
    const previous = [null, null];
    return limit => {
      for (const [series, corrected] of [false, true].entries()) {
        ctx.fillStyle = ctx.strokeStyle = corrected ? color : '#71685c';
        ctx.lineWidth = corrected ? 2.5 : 2;
        ctx.setLineDash(corrected ? [] : [4, 3]);
        ctx.beginPath();
        for (let index = frameIndex; index < limit; index++) {
          const { t, directions } = frames[index];
          const radians = corrected ? directions?.corrected?.[key] : directions?.[key];
          const last = previous[series];
          previous[series] = null;
          if (!Number.isFinite(radians)) continue;
          panel.hidden = false;
          const degrees = driftAngleDelta(toDegrees(radians), 0);
          const x = t / duration * width;
          const y = yAt(degrees);
          if (!last || t - last.t > .16) {
            ctx.fillRect(x, y, 2, 2);
          } else {
            ctx.moveTo(last.x, yAt(last.degrees));
            if (Math.abs(degrees - last.degrees) > 180) {
              // A continuous crossing at ±180° re-enters on the opposite edge.
              const delta = driftAngleDelta(degrees, last.degrees);
              const edge = delta >= 0 ? 180 : -180;
              const fraction = delta ? (edge - last.degrees) / delta : 0;
              const edgeX = last.x + (x - last.x) * fraction;
              ctx.lineTo(edgeX, yAt(edge));
              ctx.moveTo(edgeX, yAt(-edge));
            }
            ctx.lineTo(x, y);
          }
          previous[series] = { t, x, degrees };
        }
        ctx.stroke();
      }
    };
  });
  return limit => {
    if (limit <= frameIndex) return;
    for (const paint of plots) paint(limit);
    frameIndex = limit;
  };
}

function paintReplayAngles(canvas, frames, comparison, duration, maxAngle, key) {
  const ctx = canvas.getContext('2d');
  const middle = canvas.height / 2;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scale = canvas.width / duration;
  const original = key === 'raw';
  if (!original) {
    for (const [index, { change }] of comparison.entries()) {
      if (!change) continue;
      const x = frames[index].t * scale;
      const next = (frames[index + 1]?.t ?? duration) * scale;
      const left = Math.max(0, x - 3);
      const width = Math.max(6, next - x + 3);
      const [band, marker] = angleChangeColors[change];
      ctx.fillStyle = band;
      ctx.fillRect(left, 0, width, canvas.height);
      ctx.fillStyle = marker;
      ctx.fillRect(left, 0, width, 4);
    }
  }
  ctx.fillStyle = '#c4b8a4';
  ctx.fillRect(0, middle, canvas.width, 1);

  if (!original && comparison.some(entry => entry.previousAngle !== undefined)) {
    paintAngleTrace(ctx, frames, comparison, scale, middle, maxAngle, 'previousAngle');
  }
  paintAngleTrace(ctx, frames, comparison, scale, middle, maxAngle, key);
  if (!original) paintAngleTrace(ctx, frames, comparison, scale, middle, maxAngle, key, true);
  ctx.setLineDash([]);
}

function paintAngleTrace(ctx, frames, comparison, scale, middle, maxAngle, key, inferred = false) {
  const corrected = key === 'angle' || key === 'reference';
  ctx.fillStyle = ctx.strokeStyle = key === 'reference' ? '#654c86' : corrected ? '#345f5d' : '#71685c';
  ctx.lineWidth = corrected ? 2.5 : 2;
  ctx.setLineDash(inferred ? [5, 4] : []);
  ctx.beginPath();
  let previous = null;
  for (const [index, entry] of comparison.entries()) {
    const degrees = entry[key];
    if (!Number.isFinite(degrees)) {
      previous = null;
      continue;
    }
    const t = frames[index].t;
    const x = t * scale;
    const y = middle - degrees / maxAngle * (middle - 3);
    const connected = previous && t - previous.t <= .16 && Math.abs(degrees - previous.degrees) <= 180;
    const dashed = entry.inferred || previous?.inferred;
    if (connected && (!corrected || dashed === inferred)) {
      ctx.moveTo(previous.x, previous.y);
      ctx.lineTo(x, y);
    } else if (!connected && (!corrected || entry.inferred === inferred)) {
      ctx.fillRect(x, y, 2, 2);
    }
    previous = { t, x, y, degrees, inferred: entry.inferred };
  }
  ctx.stroke();
}

function compareRecordedAngles(frames) {
  if (!frames.some(frame => frame.observation)) return null;
  // Frame-by-frame export may reuse one decoded image on several output ticks.
  const observations = frames.filter((frame, index) => index === 0 || frame.observedAt !== frames[index - 1].observedAt);
  const analyzed = observations.every(frame => frame.correction)
    ? observations.map(frame => ({ ...frame.correction })) : analyzeDriftFrames(observations);
  const counts = { corrected: 0, inferred: 0 };
  for (const entry of analyzed) {
    if (entry.angle === null) continue;
    const difference = entry.raw === null ? 0 : Math.abs(driftAngleDelta(entry.angle, entry.raw));
    if (entry.inferred) entry.change = 'inferred';
    else if (difference >= visibleCorrectionDegrees) entry.change = 'corrected';
    if (entry.change) counts[entry.change]++;
    if (difference >= visibleCorrectionDegrees) entry.difference = Math.round(difference);
  }
  const byTime = new Map(observations.map(({ observedAt }, index) => [observedAt, analyzed[index]]));
  return { values: frames.map(frame => byTime.get(frame.observedAt)), counts };
}

function formatDriftDegrees(degrees) {
  if (!Number.isFinite(degrees)) return '—';
  const rounded = Math.round(degrees);
  return `${rounded > 0 ? '+' : ''}${rounded}°`;
}

function angleDifference(from, to) {
  return Number.isFinite(from) && Number.isFinite(to) ? Math.abs(driftAngleDelta(from, to)) : null;
}

function formatAngleDifference(from, to) {
  const difference = angleDifference(from, to);
  return difference === null ? '—' : `${Math.round(difference)}°`;
}

function createTrackingReadout(section, duration) {
  const trackingTime = section.querySelector('.trackingTime');
  const trackingValue = section.querySelector('.trackingValue');
  return (time, reading, maxAngle, comparison, reference) => {
    section.classList.toggle('has-tracking-cursor', time !== null);
    bindUiText(trackingTime, () => {
      const label = uiText('angleScale', maxAngle);
      trackingTime.textContent = time === null ? label : `${formatTimelineTime(time)}　${label}`;
    });
    if (time === null) {
      setUiText(trackingValue, '');
      return;
    }
    section.style.setProperty('--tracking-cursor', `${time / duration * 100}%`);
    const [state, degrees] = reading ?? [0, null];
    bindUiText(trackingValue, () => {
      const detection = uiText(detectionLabels[state]);
      const difference = comparison?.difference ? uiText('difference', comparison.difference) : '';
      const original = comparison
        ? uiText('comparisonReading', detection, formatDriftDegrees(comparison.raw),
          uiText(comparison.inferred ? 'estimated' : 'corrected'), formatDriftDegrees(comparison.angle), difference)
        : uiText('angleReading', detection, formatDriftDegrees(degrees));
      trackingValue.textContent = reference !== undefined
        ? `${original}\n${uiText('referenceReading', formatDriftDegrees(reference),
          formatAngleDifference(reference, comparison?.raw), formatAngleDifference(reference, comparison ? comparison.angle : degrees))}`
        : original;
    });
  };
}

function createCameraTimeline(section, duration) {
  let lastTime = -Infinity;
  const trackingFrames = [];
  let comparison = null;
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
      if (!track || time <= lastTime || time >= duration) return;
      lastTime = time;
      const reading = trackingReading(track);
      const [, degrees] = reading;
      const observedAt = track.lastAnalyzedAt;
      const held = track.driftReading?.held;
      if (held) pendingAngleIndex = Math.min(pendingAngleIndex, trackingFrames.length);
      else resolveHeldAngles(degrees, observedAt);
      const sample = track.samples.at(-1);
      const observation = sample?.t === observedAt ? (sample?.angleObservation ?? null) : null;
      trackingFrames.push({ t: time, reading, directions: trackingVectors(track, crop, true), observedAt, observation,
        correction: track.driftCorrection });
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
      if (time >= nextTrackingAt) {
        prepareTracking();
        paintTracking(maxAngle, pendingAngleIndex);
        showTracking(time, trackingFrames.at(-1).reading, maxAngle);
        nextTrackingAt = time + .2;
      }
    },

    finish() {
      if (!trackingFrames.length) return;
      prepareTracking();
      resolveHeldAngles(null, duration);
      paintTracking(maxAngle, pendingAngleIndex, true);
      comparison = compareRecordedAngles(trackingFrames);
      const { t, reading } = trackingFrames.at(-1);
      showTracking(t, reading, maxAngle);
    },

    mountReplay(container, paintDirections, setDirectionsVisible, loadCourse) {
      if (!trackingFrames.length) return null;
      const replay = section.cloneNode(true);
      replay.removeAttribute('id');
      replay.hidden = false;
      replay.open = false;
      const trackingPanel = replay.querySelector('.trackingTimeline');
      const showReplayTracking = createTrackingReadout(replay, duration);
      replay.querySelector('.rectangleLegend').hidden = !trackingFrames.some(frame => frame.directions?.rectangle);
      const comparisonMax = comparison?.values.reduce((max, frame) => Math.max(max, Math.ceil(Math.abs(frame.angle ?? 0)),
        Math.ceil(Math.abs(frame.raw ?? 0)), Math.ceil(Math.abs(frame.previousAngle ?? 0))), 0);
      let replayMax = comparisonMax || maxAngle;
      let referenceValues, checkedReference = false;
      const row = trackingPanel.querySelector('.trackingCar');
      if (comparison) {
        row.querySelector('.rawAnglePanel').hidden = false;
        row.querySelector('.correctedAngleLabel').hidden = false;
        row.querySelector('.previousAngleKey').hidden = !comparison.values.some(entry => entry.previousAngle !== undefined);
        row.querySelector('.angleChanges').hidden = false;
        setUiText(row.querySelector('.angleChangedCount'), 'correctedFrames', comparison.counts.corrected, visibleCorrectionDegrees);
        setUiText(row.querySelector('.angleInferredCount'), 'estimatedFrames', comparison.counts.inferred);
        replay.querySelector('.directionComparisonKey').hidden = !trackingFrames.some(frame => frame.directions?.compareDirections);
      }
      createTrackingPlots(row, trackingFrames, duration, comparison?.values)(replayMax, Infinity, true);
      container.replaceChildren(replay);
      replay.ontoggle = () => {
        if (replay.open && !checkedReference && loadCourse) {
          checkedReference = true;
          const readings = loadCourse()?.referenceReadings;
          if (readings?.size) {
            referenceValues = trackingFrames.map(frame => readings.get(frame.observedAt) ?? {});
            for (const { reference } of referenceValues) {
              if (Number.isFinite(reference)) replayMax = Math.max(replayMax, Math.ceil(Math.abs(reference)));
            }
            createTrackingPlots(row, trackingFrames, duration, comparison?.values)(replayMax, Infinity, true);
            row.querySelector('.referenceAnglePanel').hidden = false;
            const canvas = row.querySelector('.referenceAnglePlot');
            canvas.width = row.querySelector('.anglePlot').width;
            canvas.height = 84;
            const ctx = canvas.getContext('2d');
            const middle = canvas.height / 2;
            ctx.fillStyle = '#c4b8a4';
            ctx.fillRect(0, middle, canvas.width, 1);
            const scale = canvas.width / duration;
            paintAngleTrace(ctx, trackingFrames, referenceValues, scale, middle, replayMax, 'reference');
            paintAngleTrace(ctx, trackingFrames, referenceValues, scale, middle, replayMax, 'reference', true);
            ctx.setLineDash([]);
            const differences = { raw: [], angle: [] };
            const seen = new Set();
            for (const [i, frame] of trackingFrames.entries()) {
              if (seen.has(frame.observedAt)) continue;
              seen.add(frame.observedAt);
              const { reference } = referenceValues[i];
              for (const key of Object.keys(differences)) {
                const input = comparison ? comparison.values[i]?.[key] : key === 'angle' ? frame.reading[1] : null;
                const delta = angleDifference(reference, input);
                if (delta !== null) differences[key].push(delta);
              }
            }
            for (const [key, caption, selector] of [
              ['raw', 'referenceVsRaw', '.referenceRawDifference'],
              ['angle', 'referenceVsExisting', '.referenceExistingDifference'],
            ]) {
              const values = differences[key];
              const element = row.querySelector(selector);
              element.hidden = !values.length;
              if (!values.length) continue;
              const average = values.reduce((sum, value) => sum + value, 0) / values.length;
              const maximum = values.reduce((max, value) => Math.max(max, value), 0);
              setUiText(element, caption, average.toFixed(1), maximum.toFixed(1));
            }
          }
        }
        setDirectionsVisible?.(replay.open);
      };
      return (time, directionsOnly = false) => {
        const driving = time >= 0 && time < duration;
        const index = driving ? sampleIndexAtOrBefore(trackingFrames, time) : -1;
        const frame = trackingFrames[index];
        if (replay.open) paintDirections?.(frame?.directions);
        if (directionsOnly) return;
        if (!driving) {
          showReplayTracking(null, null, replayMax);
          return;
        }
        showReplayTracking(time, frame?.reading, replayMax, comparison?.values[index],
          referenceValues ? referenceValues[index]?.reference ?? null : undefined);
      };
    },
  };
}
