function formatTimelineTime(seconds) {
  const tenths = Math.round(seconds * 10);
  const minutes = Math.floor(tenths / 600);
  const withinMinute = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${minutes}:${withinMinute}`;
}

const detectionLabels = ['notTracked', 'bodyOnly', 'positionTracked'];
const detectionColors = ['#e4dccd', '#a0773e', '#517a79'];

function trackingReading(track) {
  const sample = track.samples.at(-1);
  const degrees = track.driftReading?.angle ?? null;
  if (!sample || sample.t !== track.lastAnalyzedAt) return [0, degrees];
  const position = sample.zoomValid || sample.trackingValid;
  return [position ? 2 : 1, sample.trackingValid && Number.isFinite(sample.drift) ? sample.drift : degrees];
}

function trackingVectors(track, crop) {
  const zoom = crop?.zoom ?? 1;
  const inCrop = ({ x, y, length, front, travel }) =>
    ({ x: (x - (crop?.x ?? 0)) * zoom, y: (y - (crop?.y ?? 0)) * zoom, length: length * zoom, front, travel });
  // The arrows are those of the 3D car where the drive has a course: the reading of one frame shakes, and has frames
  // without a car or without a way it points.
  if (track?.replayCourse) {
    const arrows = replayImageArrows(track.replayCourse, track.lastAnalyzedAt);
    return arrows && inCrop(arrows);
  }
  const sample = track?.samples.at(-1);
  if (!sample || sample.t !== track.lastAnalyzedAt || (!sample.frontValid && !sample.travelValid)) return null;
  return inCrop({ x: sample.x, y: sample.y, length: sample.apparentLength ?? track.shape.length,
    front: sample.frontValid ? sample.heading : null, travel: sample.travelValid ? sample.travel : null });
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

function formatDriftDegrees(degrees) {
  if (!Number.isFinite(degrees)) return '—';
  const rounded = Math.round(degrees);
  return `${rounded > 0 ? '+' : ''}${rounded}°`;
}

function createTrackingReadout(section, duration) {
  const trackingTime = section.querySelector('.trackingTime');
  const trackingValue = section.querySelector('.trackingValue');
  return (time, reading, maxAngle) => {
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
      trackingValue.textContent = uiText('angleReading', uiText(detectionLabels[state]), formatDriftDegrees(degrees));
    });
  };
}

// Shows the line the car drove in `summary`: all of it at once, or with `gradual` as far as the car has come. Returns
// what moves its dot to where the car is at a time, with the arrows for the ways the car points and moves there, or
// hides them for `null` and for a time the car was lost at.
function showDriveLine(summary, course, slides, gradual = false) {
  const locate = paintDriveLine(summary.querySelector('.driveLinePlot'), course, slides, gradual);
  const dot = summary.querySelector('.driveLineDot');
  const arrows = { travel: summary.querySelector('.driveLineTravel'), front: summary.querySelector('.driveLineFront') };
  summary.hidden = false;
  return time => {
    const place = time === null ? null : locate(time);
    dot.hidden = !place;
    for (const [way, arrow] of Object.entries(arrows)) {
      arrow.hidden = !place || !Number.isFinite(place[way]);
      if (arrow.hidden) continue;
      arrow.style.left = `${place.x * 100}%`;
      arrow.style.top = `${place.y * 100}%`;
      arrow.style.transform = `translateY(-50%) rotate(${place[way]}rad)`;
    }
    if (!place) return;
    dot.style.left = `${place.x * 100}%`;
    dot.style.top = `${place.y * 100}%`;
  };
}

// `course` is the 3D course of the drive, which is known before the video is drawn: its line is shown from the start,
// and its numbers are kept for the finished page.
function createCameraTimeline(section, duration, course = null) {
  let lastTime = -Infinity;
  const trackingFrames = [];
  let maxAngle = 1;
  let previousAngleObservation = null;
  let pendingAngleIndex = Infinity;
  let showTracking;
  let paintTracking;
  let nextTrackingAt = 0;
  const liveSummary = section.querySelector('.driveSummary');
  liveSummary.querySelector('.driveNumbers').hidden = true;
  const moveLiveDot = course && summarizeDrive(course) ? showDriveLine(liveSummary, course, driveSlides(course), true) : null;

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
    // `arrows` is false while the video shows something other than the car being followed.
    record(time, crop, track, arrows = true) {
      if (!track || time <= lastTime || time >= duration) return;
      lastTime = time;
      const reading = trackingReading(track);
      const [, degrees] = reading;
      const observedAt = track.lastAnalyzedAt;
      const held = track.driftReading?.held;
      if (held) pendingAngleIndex = Math.min(pendingAngleIndex, trackingFrames.length);
      else resolveHeldAngles(degrees, observedAt);
      trackingFrames.push({ t: time, reading, directions: arrows ? trackingVectors(track, crop) : null });
      moveLiveDot?.(time);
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
      const { t, reading } = trackingFrames.at(-1);
      showTracking(t, reading, maxAngle);
    },

    // The finished page's copy of the analysis. The line the car drove and its numbers come from the 3D course, which
    // `loadCourse` works out the first time the analysis is opened.
    mountReplay(container, paintDirections, setDirectionsVisible, loadCourse) {
      if (!trackingFrames.length) return null;
      const replay = section.cloneNode(true);
      replay.removeAttribute('id');
      replay.hidden = false;
      replay.open = false;
      const showReplayTracking = createTrackingReadout(replay, duration);
      const row = replay.querySelector('.trackingTimeline').querySelector('.trackingCar');
      createTrackingPlots(row, trackingFrames, duration)(maxAngle, Infinity, true);
      const summary = replay.querySelector('.driveSummary');
      summary.hidden = true;
      summary.querySelector('.driveNumbers').hidden = false;
      let loaded = false, moveDot, shownAt = null;
      container.replaceChildren(replay);
      replay.ontoggle = () => {
        if (replay.open && !loaded) {
          loaded = true;
          const drive = loadCourse?.() ?? null;
          const numbers = drive && summarizeDrive(drive);
          if (numbers) {
            setUiText(summary.querySelector('.drivePeak'), 'drivePeakValue', Math.round(numbers.peak));
            setUiText(summary.querySelector('.driveShare'), 'driveShareValue', Math.round(numbers.share * 100));
            setUiText(summary.querySelector('.driveLongest'), 'driveLongestValue', numbers.longest.toFixed(1));
            setUiText(summary.querySelector('.driveSwitches'), 'driveSwitchesValue', numbers.switches);
            moveDot = showDriveLine(summary, drive, driveSlides(drive));
            moveDot(shownAt);
          }
        }
        setDirectionsVisible?.(replay.open);
      };
      return time => {
        const driving = time >= 0 && time < duration;
        const frame = driving ? trackingFrames[sampleIndexAtOrBefore(trackingFrames, time)] : undefined;
        if (replay.open) paintDirections?.(frame?.directions);
        shownAt = driving ? time : null;
        moveDot?.(shownAt);
        showReplayTracking(shownAt, frame?.reading, maxAngle);
      };
    },
  };
}
