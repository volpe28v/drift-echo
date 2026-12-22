(()=>{const $=id=>document.getElementById(id),v=$('video'),ov=$('overlay'),o=ov.getContext('2d'),cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true}),pendingVideoFrames=new Set(),nativeVideoFrameCallback=v.requestVideoFrameCallback?.bind(v);if(nativeVideoFrameCallback)v.requestVideoFrameCallback=callback=>{let id=nativeVideoFrameCallback((...args)=>{pendingVideoFrames.delete(id);callback(...args)});pendingVideoFrames.add(id);return id};const clearPendingVideoFrames=()=>{pendingVideoFrames.forEach(id=>v.cancelVideoFrameCallback?.(id));pendingVideoFrames.clear()};let roi=null,backgroundFrame=null,introOverlay=null;
function state(message) {
  setUiText($('setupStatus'), message);
}
function size(){let r=v.getBoundingClientRect(),box=$('box').getBoundingClientRect();ov.width=Math.round(r.width*devicePixelRatio);ov.height=Math.round(r.height*devicePixelRatio);ov.style.width=r.width+'px';ov.style.height=r.height+'px';ov.style.left=(r.left-box.left)+'px';ov.style.top=(r.top-box.top)+'px';ov.style.right='auto';ov.style.bottom='auto';o.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);draw()}
function selectionPoint(event) {
  const { left, top, width, height } = v.getBoundingClientRect();
  if (!width || !height) return null;
  return { x: (event.clientX - left) / width * v.videoWidth, y: (event.clientY - top) / height * v.videoHeight };
}
function screen(p){let r=ov.getBoundingClientRect();return{x:p.x/v.videoWidth*r.width,y:p.y/v.videoHeight*r.height}}
const videoSource = createVideoSource(v);
const editHistory = createEditHistory(window);
const historyAnalysisVersion = 2;
const historyBackgroundVersion = 1;
let activeEdit;
const pendingEditSaves = new Map();
let workspacePhase = 'empty';
let showingOutput = false;
let preparedMp4 = null;
const outputFilename = 'drift-afterimage.mp4';
const outputVideo = $('outputVideo');
// The 3D replay keeps its own time and plays the sound of the original video, apart from the finished video.
const replayClock = $('replayClock');
// Let the media timeline wrap both the picture and the original audio together.
replayClock.loop = true;
let replayClockUrl = null;
// The 3D replay is not announced yet: it is shown only on a device that once opened the page with `?3d` at the end of
// its address, and `?3d=off` hides it there again. The cuts from the car's cameras do not depend on it.
const replayUnlocked = (() => {
  const key = 'drift-echo-3d';
  const asked = /[?&]3d(?:=([^&]*))?(?:&|$)/.exec(window.location?.search ?? '');
  const wanted = asked && asked[1] !== 'off';
  try {
    if (asked) {
      if (wanted) window.localStorage?.setItem(key, '1');
      else window.localStorage?.removeItem(key);
    }
    return asked ? wanted : window.localStorage?.getItem(key) === '1';
  } catch {
    // Without storage the address decides for this visit.
    return Boolean(wanted);
  }
})();
const driveReplayViewer = createDriveReplayViewer({
  panel: $('driveReplay'), canvas: $('replayCanvas'), onboard: $('replayOnboard'), drone: $('replayDrone'),
  watchButton: $('replayWatch'), spots: $('replaySpots'), broadcastSpot: $('replayBroadcast'), sofaSpot: $('replaySofa'), walkSpot: $('replayWalk'),
  trackCar: $('replayTrackCar'),
  orbitButton: $('replayOrbit'), orbitHelp: $('replayOrbitHelp'),
  seats: $('replaySeats'), driverSeat: $('replayDriverSeat'), roadSeat: $('replayRoadSeat'), wheelSeat: $('replayWheelSeat'), rearSeat: $('replayRearSeat'), tandemSeat: $('replayTandemSeat'),
  original: $('replayBeforeRotation'), corrected: $('replayAfterRotation'), rotationComparison: $('replayRotationComparison'),
  play: $('replayPlay'), seek: $('replaySeek'), timeLabel: $('replayTime'), status: $('replayStatus'),
  carSize: $('replayCarSize'), carSizeValue: $('replayCarSizeValue'),
  carType: $('replayCarType'), realColor: $('replayRealColor'), realColorStatus: $('replayRealColorStatus'),
  carLights: $('replayCarLights'), chaseCar: $('replayChaseCar'), getOut: $('replayGetOut'), backdropChoice: $('replayBackdrop'),
  video: replayClock, driveStart: () => outputSourceStart,
  // Keep native audio for the entire live replay. Switching back to the outside
  // mix cannot detach a MediaElementSource from this element. Export mixes separately.
  sound: null,
});
// Only one of the two plays at a time: the finished video, or the 3D replay with the sound of the original.
replayClock.onloadedmetadata = replayClock.ontimeupdate = replayClock.onseeking = replayClock.onseeked =
  replayClock.onended = replayClock.onpause = () => driveReplayViewer.sync();
replayClock.onplay = () => {
  outputVideo.pause();
  driveReplayViewer.sync();
};
const garageScreen = createReplayFullscreen({ stage: $('replayStage'), button: $('replayFull'), viewer: driveReplayViewer });
const replayFilename = 'drift-echo-3d.mp4';
let replayVideo = null, replayVideoSource = null, outputSourceStart = 0;

function forgetReplayVideo() {
  replayVideo = replayVideoSource = null;
  $('replaySave').hidden = true;
  $('replayMake').disabled = $('replayShift').disabled = false;
  setUiText($('replaySaveStatus'), '');
}

// The view, the car and the garage as they are shown now, from the start of the drive to its end, with the video's sound.
// The motor comes close wherever the view rides in the car.
async function makeReplayVideo(shift = false, direct = false) {
  const make = $('replayMake'), status = $('replaySaveStatus');
  const original = activeEdit?.file ?? $('file').files[0], rate = 30, length = driveReplayViewer.duration;
  if (make.disabled || !original || !length) return;
  forgetReplayVideo();
  replayVideoSource = original;
  make.disabled = $('replayShift').disabled = true;
  outputVideo.pause();
  replayClock.pause();
  const canvas = document.createElement('canvas');
  const ratio = shift && v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
  const longEdge = Math.max(ratio, 1/ratio);
  const shortSide = Math.min(720, 2 * Math.round(640 / longEdge));
  const longSide = Math.min(1280, 2 * Math.round(shortSide * longEdge / 2));
  canvas.width = ratio >= 1 ? longSide : shortSide;
  canvas.height = ratio >= 1 ? shortSide : longSide;
  let session, iterator, source;
  try {
    session = shift ? await DriftAudio.openFrameExport(original, canvas, rate, 8000000)
      : await DriftAudio.openCanvasExport(canvas, rate);
    if (!session) throw new Error('This browser cannot encode the video');
    const ctx = canvas.getContext('2d'), frames = Math.max(1, Math.ceil(length * rate - .000001));
    if (shift) iterator = session.frames(frames);
    const inside = [];
    let shownPercent = -1;
    for (let index = 0; index < frames; index++) {
      if (iterator) {
        const { value, done } = await iterator.next();
        source = value?.canvas ?? source;
        if (done || !source) throw new Error('Missing source frame');
      }
      const drawn = replayVideoSource === original && (shift
        ? driveReplayViewer.drawShiftTo(ctx, index / rate, source, shift)
        : driveReplayViewer.drawTo(ctx, index / rate));
      if (!drawn) throw new Error('The replay was closed');
      inside.push(drawn.inside);
      await session.addFrame(index);
      const percent = Math.floor(index / frames * 100);
      if (percent !== shownPercent) {
        shownPercent = percent;
        if (direct) {
          showWorkProgress('drawingEffects', percent, 'draw');
          $('drawingEffect').hidden = true;
        } else setUiText(status, 'replayMaking', percent);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    let video = await session.finish(), message = 'replayMade';
    if (direct) return video;
    try {
      video = await DriftAudio.addOriginalAudio(
        video, original, 0, length, shift ? session.sourceStart : outputSourceStart, replayCabinCuts(inside, rate)) ?? video;
    } catch (error) {
      console.warn('Sound could not be added to the 3D video:', error);
      message = 'replayMadeSilent';
    }
    if (replayVideoSource !== original) return;
    replayVideo = video;
    $('replaySave').hidden = false;
    setUiText(status, message);
  } catch (error) {
    if (replayVideoSource !== original) return;
    if (direct) throw error;
    console.warn('The 3D video could not be made:', error);
    setUiText(status, shift ? 'replayShiftFailed' : 'replayMakeFailed');
  } finally {
    await iterator?.return().catch(() => {});
    await session?.close().catch(() => {});
    if (source) releaseCanvas(source);
    releaseCanvas(canvas);
    if (replayVideoSource === original) make.disabled = $('replayShift').disabled = false;
  }
}
$('replayMake').onclick = () => makeReplayVideo();

$('replaySave').onclick = async () => {
  if (!replayVideo) return;
  const file = new File([replayVideo], replayFilename, { type: 'video/mp4' }), data = { files: [file] };
  if (usesMobileSaveMenu() && navigator.share && navigator.canShare?.(data)) {
    try {
      await navigator.share(data);
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  download(replayVideo, replayFilename);
};
const outputVectors = $('outputVectors');
const outputVectorContext = outputVectors.getContext('2d');
let outputUrl = null;
let outputPoster = '';
let sharingOutputUrl = null;
let liveTimeline = null;
let updateOutputDiagnostics = null;
let outputDriveStart = 0;
let outputVectorFrame = null;
const isExporting = () => workspacePhase === 'exporting';
const canSelectCar = () => workspacePhase === 'ready' || workspacePhase === 'complete' || workspacePhase === 'failed';
let selectedCar = null;
let cachedDriveAnalysis = null;
let cachedBackground = null;
let cardWordmark;
const replayLiveries = new WeakMap();
let selectionPath = [];
let groundGuide = [];
let groundProjection = null;
let groundMarker = null;
let groundAngleSet = false;
let groundAngleEstimated = false;
let driveTrack = null;
let cameraSchedule = null;
let frameExportInProgress = false;
let preparationPreview = null;
let workStage;
let workProgressPosition = 0;
const smokeTextures = new Map();

function isAutoSelected() {
  return $('visualMode').value === 'auto';
}

function isAutoZoomEnabled() {
  return $('autoZoom').checked;
}

function frameZoomSubject(crop, { targetX, targetY }, breadth) {
  const width = v.videoWidth / crop.zoom, height = v.videoHeight / crop.zoom;
  const margin = Math.min(breadth * .4, width / 4, height / 4);
  const x = Math.max(0, Math.min(v.videoWidth - width,
    Math.max(targetX - width + margin, Math.min(crop.x, targetX - margin))));
  const y = Math.max(0, Math.min(v.videoHeight - height,
    Math.max(targetY - height + margin, Math.min(crop.y, targetY - margin))));
  return x === crop.x && y === crop.y ? crop : { x, y, zoom: crop.zoom };
}

function updateCameraWork(time) {
  const subject = driveTrack;
  if (!subject?.director || !cameraSchedule || !isAutoZoomEnabled() ||
      v.ended || cameraSchedule.isWide(time)) return;
  if (subject.director.followShot) return;

  // Start the follow shot on time. The registered box can frame it before tracking locks on.
  let anchor = null;
  const { samples, box } = subject;
  for (let i = samples.length - 1; i >= 0 && time - samples[i].t <= .4; i--) {
    const sample = samples[i];
    if (sample.t > time || !(sample.zoomValid || sample.trackingValid) ||
        sample.x < 0 || sample.x >= v.videoWidth || sample.y < 0 || sample.y >= v.videoHeight) continue;
    anchor = sample;
    break;
  }
  if (!anchor && selectionPath.length && time < selectedCar.time) return;
  const { x, y, t } = anchor ?? { x: box.x + box.w / 2, y: box.y + box.h / 2, t: time };
  subject.director.startFollow(time, x, y, t);
}

function zoomCropAt(time) {
  if (v.ended || !isAutoZoomEnabled() || cameraSchedule?.isWide(time)) return null;
  const track = driveTrack;
  if (!track?.director) return null;
  const { director, shape } = track;
  const closeCrop = director.viewport(time, v.videoWidth, v.videoHeight);
  if (closeCrop) return closeCrop;
  const shot = director.followShot;
  if (shot && time - shot.targetAt > autoCameraLostAfter) return null;
  const followCrop = director.cameraViewport(shot, time, v.videoWidth, v.videoHeight);
  return followCrop ? frameZoomSubject(followCrop, shot, shape.breadth) : null;
}

function paintDriveFrame(ctx, time, { source = v, opacity = 1, preview = false, crop = zoomCropAt(time) } = {}) {
  ctx.save();
  if (preview) {
    const view = ov.getBoundingClientRect();
    ctx.scale(view.width / v.videoWidth, view.height / v.videoHeight);
  }
  if (crop) {
    ctx.scale(crop.zoom, crop.zoom);
    ctx.translate(-crop.x, -crop.y);
  }
  if (!preview || crop) ctx.drawImage(source, 0, 0);
  if (isAutoSelected()) {
    paintDriftSmoke(ctx, time, opacity);
  } else {
    paintAfterimages(ctx, time, opacity);
  }
  ctx.restore();
}

const smokeTints = { white: [250, 251, 255], dust: [226, 203, 169], haze: [238, 226, 207] };

// Bake a billowing cloud with the same shape and shading as the smoke in the 3D replay.
function makeSmokeTexture(variant, kind) {
  const canvas = document.createElement('canvas');
  const size = canvas.width = canvas.height = 144;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const seed = variant * 23.7 + 5;
  const mix = (a, b, weight) => a + (b - a) * weight;
  const ease = (from, to, value) => {
    const weight = Math.max(0, Math.min(1, (value - from) / (to - from)));
    return weight * weight * (3 - 2 * weight);
  };
  function hash(x, y) {
    const value = Math.sin(x * 41.3 + y * 289.1) * 4375.5;
    return value - Math.floor(value);
  }
  function noise(x, y) {
    const column = Math.floor(x), row = Math.floor(y);
    const right = ease(0, 1, x - column), down = ease(0, 1, y - row);
    return mix(mix(hash(column, row), hash(column + 1, row), right),
      mix(hash(column, row + 1), hash(column + 1, row + 1), right), down);
  }
  const tint = smokeTints[kind];
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const x = (column + .5) / size * 2 - 1, y = (row + .5) / size * 2 - 1;
      const radius = Math.hypot(x, y);
      if (radius >= 1) continue;
      const billow = noise(x * 1.7 + seed, y * 1.7 + seed) * .55 + noise(x * 3.9 + seed, y * 3.9 - seed) * .30 +
        noise(x * 8.6 - seed, y * 8.6 + seed) * .15;
      // The noise breaks up the outline; the second falloff keeps it inside the square image.
      const alpha = (1 - ease(.15, 1, radius + (billow - .5) * .8)) * (1 - ease(.82, 1, radius)) * (.7 + .6 * billow);
      const light = Math.max(.62, Math.min(1, .88 - .13 * y + .34 * (billow - .5)));
      const at = (row * size + column) * 4;
      for (let channel = 0; channel < 3; channel++) image.data[at + channel] = tint[channel] * light;
      image.data[at + 3] = 255 * Math.min(1, alpha);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function releaseSmokeTextures() {
  for (const variants of smokeTextures.values()) variants.forEach(releaseCanvas);
  smokeTextures.clear();
}

function paintDriftSmoke(ctx, time, opacity) {
  const smoke = driveTrack?.smoke;
  if (opacity <= 0 || !smoke) return;
  for (const puff of smoke.puffs) {
    const age = time - puff.t;
    if (age < 0 || age >= puff.life) continue;
    const haze = puff.kind === 'haze';
    const progress = age / puff.life;
    const fade = (1 - progress) ** (haze ? 1.22 : 1.5);
    const rise = Math.min(1, age / (haze ? .32 : .12));
    const fadeIn = .32 + .68 * rise * rise * (3 - 2 * rise);
    const alpha = puff.alpha * fade * fadeIn * opacity;
    if (alpha <= .008) continue;
    let textures = smokeTextures.get(puff.kind);
    if (!textures) {
      textures = Array.from({ length: smokeVariants }, (_, variant) => makeSmokeTexture(variant, puff.kind));
      smokeTextures.set(puff.kind, textures);
    }
    const spread = puff.size + puff.growth * (1 - (1 - progress) ** 2);
    const lift = puff.lift ?? 0;
    const loft = lift ? 1 - Math.exp(-age / (haze || puff.kind === 'white' ? .55 : .20)) : 0;
    const height = spread * (haze ? .48 + .20 * loft : .75);
    const x = puff.x + puff.vx * age;
    const y = puff.y + puff.vy * age - lift * loft;
    ctx.globalAlpha = alpha;
    ctx.drawImage(textures[puff.texture], x - spread / 2, y - height / 2, spread, height);
  }
}

function paintTrackingRectangle(ctx, rectangle, scaleX, scaleY) {
  const { x, y, length, breadth, heading, orientationCandidate } = rectangle;
  let corners = rectangle.corners;
  if (!corners) {
    const cos = Math.cos(heading), sin = Math.sin(heading);
    const dx = cos * length / 2, dy = sin * length / 2;
    const sx = -sin * breadth / 2, sy = cos * breadth / 2;
    corners = [
      { x: x - dx - sx, y: y - dy - sy }, { x: x + dx - sx, y: y + dy - sy },
      { x: x + dx + sx, y: y + dy + sy }, { x: x - dx + sx, y: y - dy + sy },
    ];
  }
  ctx.save();
  if (!orientationCandidate) ctx.setLineDash([4, 3]);
  ctx.beginPath();
  // A car read as a box is drawn as one: its floor, its roof, and the four edges between them.
  const { frame } = rectangle;
  for (const loop of frame ? [frame.slice(0, 4), frame.slice(4)] : [corners]) {
    ctx.moveTo(loop[0].x * scaleX, loop[0].y * scaleY);
    for (let i = 1; i < loop.length; i++) ctx.lineTo(loop[i].x * scaleX, loop[i].y * scaleY);
    ctx.closePath();
  }
  for (let i = 0; frame && i < 4; i++) {
    ctx.moveTo(frame[i].x * scaleX, frame[i].y * scaleY);
    ctx.lineTo(frame[i + 4].x * scaleX, frame[i + 4].y * scaleY);
  }
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#152923';
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#42dfaa';
  ctx.stroke();
  ctx.restore();
}

// `settled` draws the directions as the analysis left them, where it changed what was first read.
function paintTrackingVectors(ctx, vectors, scaleX, scaleY) {
  if (!vectors || !scaleX || !scaleY) return;
  const x = vectors.x * scaleX, y = vectors.y * scaleY;
  const size = Math.max(20, Math.min(110, vectors.length * Math.min(scaleX, scaleY)));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  function paintArrow(direction, length, color) {
    if (!Number.isFinite(direction)) return;
    const dx = Math.cos(direction) * scaleX, dy = Math.sin(direction) * scaleY;
    const screenDirection = Math.atan2(dy, dx);
    const tipX = x + Math.cos(screenDirection) * length;
    const tipY = y + Math.sin(screenDirection) * length;
    const head = Math.min(11, length * .43);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(tipX, tipY);
    for (const side of [-1, 1]) {
      const angle = screenDirection + side * .55;
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - Math.cos(angle) * head, tipY - Math.sin(angle) * head);
    }
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  // The travel arrow extends past the front arrow when both point the same way.
  paintArrow(vectors.travel, size * 1.25, '#1676d2');
  paintArrow(vectors.front, size * .85, '#de7517');
  ctx.restore();
}

function paintLiveVectors(crop) {
  const diagnosis = $('cameraTimeline');
  if (diagnosis.hidden || !diagnosis.open) return;
  paintTrackingVectors(o, trackingVectors(driveTrack, crop),
    ov.width / devicePixelRatio / v.videoWidth, ov.height / devicePixelRatio / v.videoHeight);
}

// `arrows` is false for a picture that is not the video, where the arrows would point at nothing.
function drawRecordedPreview(canvas, crop, arrows = true) {
  o.save();
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.clearRect(0, 0, ov.width, ov.height);
  o.drawImage(canvas, 0, 0, ov.width, ov.height);
  o.restore();
  if (arrows) paintLiveVectors(crop);
}

function forEachFollower(samples, time, count, delay, drawFollower) {
  for (let car = count; car >= 1; car--) {
    const target = time - car * delay;
    const index = sampleIndexAtOrBefore(samples, target);
    if (index < 0) continue;

    const before = samples[index];
    const after = samples[index + 1];
    const closest = after && after.t <= time && after.t - target < target - before.t ? after : before;
    drawFollower(closest);
  }
}

function drawFollowers(time, drawFollower) {
  const count = Number($('chaseCount').value);
  const delay = Number($('chaseDist').value) / 10;
  if (driveTrack) forEachFollower(driveTrack.chase, time, count, delay, drawFollower);
}

function nearestSampleIndex(samples, time) {
  const before = sampleIndexAtOrBefore(samples, time);
  if (before < 0) return 0;
  const after = samples[before + 1];
  return after && after.t - time < time - samples[before].t ? before + 1 : before;
}

const strobeInterval = .25;
const endTrailStride = 3;

function collectStrobeStamps(track, samples, time, carLength) {
  const minMovement = Math.max(2, carLength * .025);
  const minSpacing = Math.max(2, carLength * .22);
  while (track.nextSlot * strobeInterval <= time) {
    const stampTime = track.nextSlot++ * strobeInterval;
    const index = sampleIndexAtOrBefore(samples, stampTime);
    const sample = samples[index];
    if (!sample?.sprite || stampTime - sample.t > .085 || index < 1) continue;

    const earlierIndex = sampleIndexAtOrBefore(samples, sample.t - .1);
    const earlier = samples[earlierIndex < 0 ? index - 1 : earlierIndex];
    if (sample.t - earlier.t > .19 || Math.hypot(sample.x - earlier.x, sample.y - earlier.y) < minMovement) continue;

    // Keep the frame cadence, skipping positions too close to the last actual stamp.
    const previous = track.stamps[track.stamps.length - 1]?.sample;
    if (previous && Math.hypot(sample.x - previous.x, sample.y - previous.y) < minSpacing) continue;
    sample.strobeAt = stampTime;
    track.stamps.push({ t: stampTime, sample });
  }
}

function forEachStrobeStamp(stamps, samples, time, sourceEnd, options, drawStamp) {
  const { lifetime, maxDistance } = options;
  const end = Math.min(time, sourceEnd);
  const current = samples[sampleIndexAtOrBefore(samples, end)];
  if (!current || maxDistance <= 0) return;

  const first = sampleIndexAtOrBefore(stamps, time - lifetime) + 1;
  for (let i = first; i < stamps.length && stamps[i].t <= end; i++) {
    const { t: stampTime, sample } = stamps[i];
    const distance = current.pathDistance - sample.pathDistance;
    if (distance >= maxDistance) continue;
    const edge = Math.min(1, (maxDistance - distance) / (maxDistance * .2));
    const distanceFade = edge * edge * (3 - 2 * edge);
    drawStamp(sample, .9 * (1 - (time - stampTime) / lifetime) * distanceFade, stampTime);
  }
}

function isStrobeSelected() {
  return $('visualMode').value === 'strobe';
}

function updateStrobeTrack(time) {
  const track = driveTrack;
  if (track && time >= track.strobe.nextSlot * strobeInterval) {
    collectStrobeStamps(track.strobe, track.samples, time, track.shape.length);
  }
}

function releaseExpiredTrackImages(track, time, { recentSeconds, strobeSeconds, trailLengths }) {
  const { samples, chase, strobe, shape } = track;
  const current = samples.at(-1);
  if (!current) return;

  const recentCutoff = time - recentSeconds;
  // A follower can reuse the last available image before its requested time.
  const chaseAnchor = chase[sampleIndexAtOrBefore(chase, recentCutoff)];
  const strobeCutoff = time - strobeSeconds;
  const trailDistance = shape.length * trailLengths;

  // Keep all observations for the final trail's spacing and opacity.
  while (track.spriteReleaseIndex < samples.length - 1) {
    const index = track.spriteReleaseIndex;
    const sample = samples[index];
    if (sample.t >= recentCutoff || sample === chaseAnchor ||
        current.pathDistance - sample.pathDistance <= trailDistance) break;
    track.spriteReleaseIndex++;
    if (index % endTrailStride === 0 || sample.strobeAt > strobeCutoff) continue;
    releaseSprite(sample.sprite);
    sample.sprite = null;
  }

  // A stamp can outlive the frame's use in other modes.
  while (strobe.expiredCount < strobe.stamps.length && strobe.stamps[strobe.expiredCount].t <= strobeCutoff) {
    const { sample } = strobe.stamps[strobe.expiredCount++];
    if (sample.index >= track.spriteReleaseIndex || sample.index % endTrailStride === 0) continue;
    releaseSprite(sample.sprite);
    sample.sprite = null;
  }
}

function drawStrobe(time, drawStamp) {
  const track = driveTrack;
  if (!track) return;
  forEachStrobeStamp(track.strobe.stamps, track.samples, time, v.duration, {
    lifetime: strobeLifetime(), maxDistance: track.shape.length * Number($('strobeLen').value),
  }, drawStamp);
}

function strobeLifetime() { return Number($('strobeTime').value); }

const strobeEndFadeMs = 400;

function strobeFinishDuration() {
  let hasStamps = false;
  drawStrobe(v.duration, () => { hasStamps = true; });
  return hasStamps ? strobeEndFadeMs : 0;
}

function strobeFinishOpacity(elapsed) {
  const progress = Math.min(1, elapsed / strobeEndFadeMs);
  return 1 - progress * progress * (3 - 2 * progress);
}

function draw(mediaTime, opacity = 1) {
  if (!v.videoWidth) return;
  if (workStage === 'prepare' && preparationPreview) {
    o.clearRect(0, 0, ov.width, ov.height);
    o.drawImage(preparationPreview, 0, 0, ov.width / devicePixelRatio, ov.height / devicePixelRatio);
    paintSelectionBox(selectedCar.box);
    return;
  }
  if (frameExportInProgress) return;
  o.clearRect(0, 0, ov.width, ov.height);
  if (isExporting()) {
    const time = typeof mediaTime === 'number' ? mediaTime : v.currentTime;
    const crop = zoomCropAt(time);
    paintDriveFrame(o, time, { opacity, preview: true, crop });
    paintLiveVectors(crop);
    return;
  }

  if (groundGuide.length || groundMarker) {
    o.save();
    o.strokeStyle = '#ffe691';
    o.shadowColor = '#122b24';
    o.shadowBlur = 3;
    o.lineWidth = 2;
    if (groundGuide.length) {
      o.beginPath();
      for (const [index, point] of groundGuide.entries()) {
        const { x, y } = screen(point);
        if (index === 0) o.moveTo(x, y);
        else o.lineTo(x, y);
      }
      o.closePath();
      o.stroke();
    }
    if (groundMarker) {
      o.beginPath();
      if (groundMarker.segments) {
        for (const [start, end] of groundMarker.segments) {
          const a = screen(start), b = screen(end);
          o.moveTo(a.x, a.y);
          o.lineTo(b.x, b.y);
        }
      } else {
        const { width, height } = ov.getBoundingClientRect();
        const scaleX = width / v.videoWidth, scaleY = height / v.videoHeight;
        const { x, y, radiusX, radiusY, rotation } = groundMarker;
        o.ellipse(x * scaleX, y * scaleY, radiusX * scaleX, radiusY * scaleY, rotation, 0, Math.PI * 2);
      }
      o.stroke();
    }
    o.restore();
  }

  if (!roi || (roi === selectedCar?.box && !viewingSelectedFrame())) return;
  paintSelectionBox(roi);
}

function paintSelectionBox(box) {
  if (box === selectedCar?.box) {
    const corrected = selectedCar.groundRectangle;
    const raw = selectedCar.detectedRectangle;
    const rectangle = corrected ? { corners: corrected.corners, frame: corrected.frame, orientationCandidate: corrected.usable }
      : raw && { ...raw, orientationCandidate: !groundProjection &&
        raw.apparentLength !== undefined };
    if (rectangle) {
      paintTrackingRectangle(o, rectangle, ov.width / devicePixelRatio / v.videoWidth,
        ov.height / devicePixelRatio / v.videoHeight);
      return;
    }
  }
  const a = screen(box), b = screen({ x: box.x + box.w, y: box.y + box.h });
  o.save();
  o.strokeStyle = '#b7ff3c';
  o.lineWidth = 2;
  o.setLineDash([7, 5]);
  o.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
  o.restore();
}

$('file').onchange = async event => {
  const fileInput = event.target;
  const file = fileInput.files[0];
  if (!file || isExporting()) return;
  const edit = activeEdit = { file };
  directShiftSettings = null;
  workspacePhase = 'loading';
  showingOutput = false;
  resetCameraTimeline();
  releaseAnalysisImages();
  driveTrack = null;
  releaseSelectedCar(selectedCar);
  selectedCar = null;
  cachedDriveAnalysis = null;
  cachedBackground = null;
  groundGuide = [];
  groundProjection = null;
  groundMarker = null;
  groundAngleSet = false;
  $('groundAngle').value = '0';
  showGroundAngle(0);
  selectionGesture = roi = null;
  pendingCarSelection = selectionPointerRelease = null;
  resetOutput();
  driveReplayViewer.setCarSize(null);
  $('driveReplay').restorePaint?.(null);
  driveReplayViewer.setCarType('sedan');
  driveReplayViewer.setRealColor(false);
  driveReplayViewer.setBackdrop('loft');
  ready();
  setUiText($('saveStatus'), '');
  setUiText($('progress'), '');
  $('effectDetails').open = false;
  $('empty').classList.remove('hidden');
  v.classList.add('hidden');
  state('loadingVideo');
  const loading = videoSource.open(file);
  const signal = videoSource.signal;
  try {
    await loading;
    if (signal?.aborted || activeEdit !== edit) return;
    try {
      const frame = grabSelectionFrame();
      applyEstimatedGroundAngle(frame);
      if (!groundAngleSet) applyEstimatedGroundAngle(grabSelectionFrame(960), undefined, true);
      if (!groundAngleSet) applyGroundEstimate(estimateTileTilt(frame));
    } catch (error) {
      console.warn('Could not estimate the initial tilt:', error);
    }
    $('studio').style.setProperty('--video-aspect', String(v.videoWidth / v.videoHeight));
    $('empty').classList.add('hidden');
    v.classList.remove('hidden');
    $('sourceTime').max = String(Math.max(0, v.duration - .001));
    updateSourceTime();
    state('checkingHistory');
    await pendingEditSaves.get(file.size);
    if (signal?.aborted || activeEdit !== edit) return;
    try {
      const remembered = await editHistory.find(file, signal);
      edit.id = remembered?.id;
      edit.previous = remembered?.record;
    } catch (error) {
      if (error.name !== 'AbortError') console.warn('Could not open the previous edit:', error);
    }
    if (signal?.aborted || activeEdit !== edit) return;
    const previous = edit.previous;
    const canRestore = previous?.selection && previous.effects && previous.tilt &&
      previous.width === v.videoWidth && previous.height === v.videoHeight;
    if (canRestore) {
      workspacePhase = 'history';
      state('');
      ready();
      $('restoreEdit').focus({ preventScroll: true });
    } else {
      edit.previous = null;
      workspacePhase = 'ready';
      showCarSelection();
      $('box').focus({ preventScroll: true });
    }
    size();
    scrollToPreview($('box'));
  } catch (error) {
    if (signal?.aborted || activeEdit !== edit) return;
    console.warn(error);
    workspacePhase = 'empty';
    ready();
    fileInput.value = '';
    $('empty').classList.remove('hidden');
    v.classList.add('hidden');
    state('unreadableVideo');
  }
};
window.addEventListener('resize', size);
new ResizeObserver(size).observe(v);
v.addEventListener('timeupdate', () => {
  if (!isExporting() || !isAutoSelected()) draw();
});
v.addEventListener('seeked', () => {
  if (canSelectCar()) {
    updateSourceTime();
    ready();
  }
  if (!isExporting()) draw();
});

function viewingSelectedFrame() {
  return Boolean(selectedCar) && Math.abs(v.currentTime - selectedCar.time) <= .018;
}

function updateSourceTime(time = v.currentTime) {
  const input = $('sourceTime');
  input.value = String(time);
  const label = formatTimelineTime(time);
  input.setAttribute('aria-valuetext', label);
  $('sourceTimeValue').textContent = label;
}

$('sourceTime').oninput = event => {
  if (!canSelectCar() || selectionGesture) return;
  pendingCarSelection = null;
  v.pause();
  const time = Number(event.target.value);
  if (time !== v.currentTime) v.currentTime = time;
  updateSourceTime(time);
  showCarSelection();
  draw();
};

let selectionGesture = null;
let selectionPointerRelease = null;
let pendingCarSelection = null;
const selectionDragThreshold = 8;

function showCarSelection() {
  if (!selectedCar) state('tapCar');
  else if (viewingSelectedFrame()) state('carSelected');
  else state('reselectCar');
  ready();
}

function ready() {
  const selectable = canSelectCar() && !v.seeking;
  $('sourceView').hidden = showingOutput;
  $('outputView').hidden = !showingOutput;
  $('uploadActions').hidden = workspacePhase !== 'empty';
  const choosingHistory = workspacePhase === 'history' || workspacePhase === 'restoring';
  $('previousEdit').hidden = workspacePhase !== 'history';
  $('editorActions').hidden = workspacePhase === 'empty' || workspacePhase === 'loading' || choosingHistory;
  // What to do next, for someone who has not made a video before: gone once the video is being made.
  $('setupSteps').hidden = choosingHistory || isExporting();
  const step = workspacePhase === 'empty' ? 0 : selectedCar ? 2 : 1;
  for (const [index, id] of ['stepChoose', 'stepTap', 'stepDraw'].entries()) {
    $(id).className = index < step ? 'done' : '';
    $(id).ariaCurrent = index === step ? 'step' : null;
  }
  $('replaceVideo').hidden = workspacePhase === 'empty' || isExporting();
  $('returnToOutput').hidden = !outputUrl || showingOutput;
  $('sourceSeek').hidden = workspacePhase === 'empty' || workspacePhase === 'loading' || choosingHistory || isExporting();
  $('sourceTime').disabled = !canSelectCar();
  $('box').classList.toggle('calibrate', canSelectCar());
  $('groundAngle').disabled = !selectable;
  $('file').disabled = isExporting();
  $('analyze').disabled = !selectable || !selectedCar;
  $('analyze').hidden = !canSelectCar() || !selectedCar;
  $('shiftTab').disabled = $('shiftCars').disabled = isExporting();
  $('shiftAdjust').disabled = $('analyze').disabled;
  $('driveReplay').syncCarTabs?.();
  setUiText($('analyzeLabel'), $('visualMode').value === 'shift' ? 'shiftMake' : outputUrl ? 'remake' : 'create');
  $('uiLanguage').disabled = isExporting();
  if (!isExporting()) $('onboardCuts').disabled = $('onboardWipe').disabled = false;
  $('groundAnglePrompt').hidden = $('analyze').disabled || groundAngleSet;
  $('adjustOutput').hidden = !outputUrl;
  $('webm').disabled = !outputUrl || isExporting() || sharingOutputUrl === outputUrl;
  $('png').disabled = $('csv').disabled = !selectable || !driveTrack?.samples.length;
}

function showGroundAngle(angle, estimated = false) {
  groundAngleEstimated = estimated;
  bindUiText($('groundAngleValue'), () => {
    $('groundAngleValue').textContent = estimated ? uiText('autoDegrees', angle) : `${angle}°`;
  });
  bindUiText($('groundAngle'), () => {
    const degrees = angle ? uiText('degreeText', angle) : uiText('noTilt');
    $('groundAngle').setAttribute('aria-valuetext', estimated ? uiText('autoTiltText', degrees) : degrees);
  });
}

function setGroundAngle(angle, estimated = false) {
  if (cachedDriveAnalysis?.tilt !== angle) cachedDriveAnalysis = null;
  groundAngleSet = true;
  $('groundAnglePrompt').hidden = true;
  $('groundAngle').value = String(angle);
  const guide = angle > 0 ? groundGuideForTilt(v.videoWidth, v.videoHeight, angle) : null;
  groundGuide = guide?.corners ?? [];
  groundProjection = guide ? createGroundProjection(guide.corners, guide.ratio, guide.eye) : null;
  showGroundAngle(angle, estimated);
}

function applyEstimatedGroundAngle(frame, carBox, distantMarkers = false) {
  if (!frame || groundAngleSet) return;
  applyGroundEstimate(estimateGroundTilt(frame, carBox, distantMarkers));
}

function applyGroundEstimate(estimate) {
  if (!estimate) return;
  groundMarker = estimate.marker;
  // A shallower correction reduces distortion of the detected car rectangle.
  setGroundAngle(Math.max(0, estimate.angle - 10), true);
}

$('groundAngle').oninput = () => {
  setGroundAngle(Number($('groundAngle').value));
  refreshSelectedCarRectangle();
  draw();
};
$('replaceVideo').onclick = () => {
  const input = $('file');
  // Browsers otherwise ignore selecting the same file twice in a row.
  input.value = '';
  input.click();
};

function reusePreviousBackground(edit) {
  const background = edit.previous?.background;
  if (background?.version === historyBackgroundVersion && background.frame?.p && background.frame?.noise) {
    cachedBackground = { file: edit.file, frame: background.frame };
  }
}

$('startFreshEdit').onclick = () => {
  if (workspacePhase !== 'history') return;
  reusePreviousBackground(activeEdit);
  activeEdit.previous = null;
  applyEditEffects(defaultEditEffects);
  workspacePhase = 'ready';
  showCarSelection();
  $('box').focus({ preventScroll: true });
};

$('restoreEdit').onclick = async () => {
  if (workspacePhase !== 'history') return;
  const edit = activeEdit;
  const { selection, effects, tilt, marker } = edit.previous;
  const signal = videoSource.signal;
  workspacePhase = 'restoring';
  state('loadingSettings');
  ready();
  try {
    await videoSource.seek(selection.time, signal);
    if (signal?.aborted || activeEdit !== edit) return;
    const sprite = restoreSelectionSprite(selection);
    groundMarker = marker;
    setGroundAngle(tilt.degrees, tilt.estimated);
    groundAngleSet = tilt.confirmed;
    reusePreviousBackground(edit);
    workspacePhase = 'ready';
    confirmCar(selection.box, selection.heading, selection.shape.length, selection.shape,
      sprite, selection.cropOrigin, selection.mask);
    selectedCar.time = selection.time;
    applyEditEffects(effects);
    updateSourceTime();
    state('settingsRestored');
    $('analyze').focus({ preventScroll: true });
  } catch (error) {
    if (signal?.aborted || activeEdit !== edit) return;
    console.warn('Could not restore the previous edit:', error);
    workspacePhase = 'ready';
    ready();
    state('restoreFailed');
  }
};

function restoreSelectionSprite({ sprite, mask, cropOrigin }) {
  if (!sprite || !mask || !cropOrigin) return null;
  const canvas = document.createElement('canvas');
  canvas.width = mask.w;
  canvas.height = mask.h;
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(v, cropOrigin.x, cropOrigin.y, sprite.w, sprite.h, 0, 0, mask.w, mask.h);
    const image = ctx.getImageData(0, 0, mask.w, mask.h);
    for (let i = 0; i < mask.p.length && i < mask.w * mask.h; i++) image.data[i * 4 + 3] = mask.p[i] ? 235 : 0;
    ctx.putImageData(image, 0, 0);
    return { ...sprite, canvas };
  } catch (error) {
    releaseCanvas(canvas);
    throw error;
  }
}

function refreshSelectedCarRectangle() {
  if (!selectedCar) return;
  selectedCar.groundRectangle = groundProjection
    ? measureCarBox(selectedCar.sprite, selectedCar.mask, groundProjection, selectedCar.groundWorkspace)
    : null;
}

function grabSelectionFrame(longEdge = 360) {
  const scale = Math.min(1, longEdge / Math.max(v.videoWidth, v.videoHeight));
  return grab(Math.max(1, Math.round(v.videoWidth * scale)));
}

function captureSelectionImage(frame, car) {
  const canvas = document.createElement('canvas');
  canvas.width = car.w;
  canvas.height = car.h;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(car.w, car.h);
  const mask = { w: car.w, h: car.h, p: new Uint8Array(car.w * car.h),
    count: car.pixels.length, sumX: 0, sumY: 0, xx: 0, xy: 0, yy: 0 };
  for (const index of car.pixels) {
    const x = index % frame.W - car.left;
    const y = Math.floor(index / frame.W) - car.top;
    const target = (y * car.w + x) * 4;
    const source = index * 4;
    image.data[target] = frame.p[source];
    image.data[target + 1] = frame.p[source + 1];
    image.data[target + 2] = frame.p[source + 2];
    image.data[target + 3] = 235;
    mask.p[target / 4] = 1;
    mask.sumX += x;
    mask.sumY += y;
    mask.xx += x * x;
    mask.xy += x * y;
    mask.yy += y * y;
  }
  ctx.putImageData(image, 0, 0);
  const sprite = {
    canvas, x: (car.left + car.w / 2) / frame.scale, y: (car.top + car.h / 2) / frame.scale,
    w: car.w / frame.scale, h: car.h / frame.scale,
  };
  return { sprite, mask };
}

function confirmCar(box, heading, length, shape, sprite, cropOrigin, mask, frame) {
  releaseSelectedCar(selectedCar);
  cachedDriveAnalysis = null;
  directShiftSettings = null;
  selectedCar = {
    box: { ...box }, heading, sprite, mask, cropOrigin, time: v.currentTime,
    detectedRectangle: fitCarRectangle(sprite, mask, length), groundWorkspace: {},
    introSprite: sprite && cropOrigin ? captureIntroSprite(v, sprite, cropOrigin.x, cropOrigin.y) : null,
    shape: { length, breadth: shape?.breadth ?? Math.min(box.w, box.h, length * .72) },
  };
  applyEstimatedGroundAngle(frame, box);
  refreshSelectedCarRectangle();
  roi = selectedCar.box;
  showCarSelection();
  draw();
}

async function detectCarAt(tap) {
  const signal = videoSource.signal;
  const time = v.currentTime;
  const priorPhase = workspacePhase;
  workspacePhase = 'detecting';
  ready();
  state('findingCar');
  draw();
  try {
    const reference = grabSelectionFrame();
    const selection = createCarSelection(reference, tap);
    const car = await videoSource.withRestoredPosition(async seek => {
      const stages = selectionSearchStages(time, v.duration);
      for (const [stage, times] of stages.entries()) {
        if (!times.length) continue;
        if (stage > 0) state('widenSearch');
        for (const target of times) {
          await seek(target);
          selection.compare(grabSelectionFrame());
        }
        const found = selection.find();
        if (found) return found;
      }
      return null;
    }, signal);
    if (signal?.aborted) return;
    workspacePhase = priorPhase;
    if (!car) {
      ready();
      state('carNotFound');
      return;
    }
    const s = reference.scale;
    const padX = Math.max(2, car.w * .045), padY = Math.max(2, car.h * .045);
    const x = Math.max(0, (car.left - padX) / s);
    const y = Math.max(0, (car.top - padY) / s);
    const w = Math.min(v.videoWidth, (car.left + car.w + padX) / s) - x;
    const h = Math.min(v.videoHeight, (car.top + car.h + padY) / s) - y;
    const { sprite, mask } = captureSelectionImage(reference, car);
    confirmCar({ x, y, w, h }, car.heading, car.length, { length: car.length, breadth: car.breadth },
      sprite, { x: car.left / s, y: car.top / s }, mask, reference);
  } catch (error) {
    if (signal?.aborted) return;
    console.warn(error);
    workspacePhase = priorPhase;
    ready();
    state('autoSelectFailed');
  }
}

const selectionSurface = $('box');
const mouseSelection = Symbol('mouse selection');

function pointInsideVideo(point) {
  return point && point.x >= 0 && point.x < v.videoWidth && point.y >= 0 && point.y < v.videoHeight;
}

function beginSelectionGesture(event, pointerId, usesMouse) {
  if (!canSelectCar() || event.button !== 0) return false;
  const start = selectionPoint(event);
  if (!pointInsideVideo(start)) return false;
  // A new primary press can recover if the browser lost the previous release.
  cancelSelectionGesture();
  pendingCarSelection = null;
  selectionPointerRelease = null;
  selectionGesture = { pointerId, usesMouse, clientX: event.clientX, clientY: event.clientY, start, dragging: false };
  return true;
}

selectionSurface.onpointerdown = event => {
  if (event.isPrimary === false || !beginSelectionGesture(event, event.pointerId, event.pointerType === 'mouse')) return;
  try {
    selectionSurface.setPointerCapture?.(event.pointerId);
  } catch {
    // The window still receives movement and release if pointer capture is unavailable.
  }
};

selectionSurface.onmousedown = event => {
  // A normal mouse press follows pointerdown. Also support viewers that send only mouse events.
  if (!selectionGesture || selectionGesture.pointerId === mouseSelection) beginSelectionGesture(event, mouseSelection, true);
};
selectionSurface.ondragstart = event => {
  if (canSelectCar()) event.preventDefault();
};

selectionSurface.onclick = event => {
  if (!canSelectCar() || event.button !== 0) return;
  if (selectionPointerRelease && event.timeStamp - selectionPointerRelease.timeStamp <= 500 &&
      Math.hypot(event.clientX - selectionPointerRelease.clientX, event.clientY - selectionPointerRelease.clientY) < 8) return;
  const point = selectionPoint(event);
  if (!pointInsideVideo(point)) return;
  cancelSelectionGesture();
  return selectOnCurrentFrame(() => detectCarAt(point));
};

function updateSelectionDrag(event, gesture) {
  if (!gesture.dragging && Math.hypot(event.clientX - gesture.clientX, event.clientY - gesture.clientY) < selectionDragThreshold) return;
  const point = selectionPoint(event);
  if (!point) return;
  gesture.dragging = true;
  const { start } = gesture;
  const x = Math.max(0, Math.min(v.videoWidth, point.x));
  const y = Math.max(0, Math.min(v.videoHeight, point.y));
  roi = { x: Math.min(start.x, x), y: Math.min(start.y, y), w: Math.abs(start.x - x), h: Math.abs(start.y - y) };
}

function moveSelectionGesture(event, pointerId) {
  if (!selectionGesture || selectionGesture.pointerId !== pointerId || !canSelectCar()) return;
  if (event.clientX === selectionGesture.lastX && event.clientY === selectionGesture.lastY) return;
  selectionGesture.lastX = event.clientX;
  selectionGesture.lastY = event.clientY;
  updateSelectionDrag(event, selectionGesture);
  if (selectionGesture.dragging) draw();
}

function finishSelectionGesture(event, pointerId) {
  const gesture = selectionGesture;
  if (!gesture || gesture.pointerId !== pointerId) return;
  selectionPointerRelease = { clientX: event.clientX, clientY: event.clientY, timeStamp: event.timeStamp };
  selectionGesture = null;
  if (!canSelectCar()) {
    roi = selectedCar?.box ?? null;
    draw();
    return;
  }
  updateSelectionDrag(event, gesture);
  if (!gesture.dragging) return selectOnCurrentFrame(() => detectCarAt(gesture.start));
  if (!roi || roi.w < 5 || roi.h < 5) {
    roi = selectedCar?.box ?? null;
    draw();
    state('boxCar');
    return;
  }
  const box = roi;
  return selectOnCurrentFrame(() => confirmDraggedCar(box));
}

window.addEventListener('pointermove', event => moveSelectionGesture(event, event.pointerId), true);
window.addEventListener('pointerup', event => finishSelectionGesture(event, event.pointerId), true);
window.addEventListener('mousemove', event => {
  if (selectionGesture?.usesMouse) moveSelectionGesture(event, selectionGesture.pointerId);
}, true);
window.addEventListener('mouseup', event => {
  if (event.button === 0 && selectionGesture?.usesMouse) return finishSelectionGesture(event, selectionGesture.pointerId);
}, true);

async function selectOnCurrentFrame(select) {
  const request = {};
  pendingCarSelection = request;
  const signal = videoSource.signal;
  if (v.seeking) {
    state('seeking');
    try {
      await videoSource.seek(v.currentTime, signal);
    } catch (error) {
      if (pendingCarSelection === request && !signal?.aborted) {
        pendingCarSelection = null;
        roi = selectedCar?.box ?? null;
        draw();
        state('seekFailed');
      }
      return;
    }
  }
  if (pendingCarSelection !== request || signal?.aborted || !canSelectCar()) return;
  pendingCarSelection = null;
  return select();
}

function confirmDraggedCar(box) {
  try {
    const frame = grab();
    const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const capture = { box };
    const sprite = captureSprite(frame, center, undefined, capture);
    const detected = fitCarRectangle(sprite, capture.mask);
    const rectangle = detected?.usable ? detected : null;
    const heading = rectangle?.heading ?? estimateBodyAxis(frame, center, box);
    const mask = capture.mask;
    const cropOrigin = mask ? { x: (mask.x - mask.w / 2) / frame.scale, y: (mask.y - mask.h / 2) / frame.scale } : null;
    confirmCar(box, heading, rectangle?.length ?? Math.max(box.w, box.h) * .88, rectangle, sprite, cropOrigin, mask, frame);
  } catch (error) {
    console.warn(error);
    roi = selectedCar?.box ?? null;
    draw();
    state('frameUnreadable');
  }
}

function cancelSelectionGesture() {
  if (!selectionGesture) return;
  selectionGesture = null;
  roi = selectedCar?.box ?? null;
  draw();
}

window.addEventListener('pointercancel', event => {
  if (selectionGesture?.pointerId === event.pointerId) cancelSelectionGesture();
});
window.addEventListener('blur', cancelSelectionGesture);
function grab(maxWidth = 640, source = v) {
  // A frame that was already read out of the decoder is used as it is.
  if (source.picture) return { ...source.picture, scale: source.picture.W / v.videoWidth };
  if (source.timestamp !== undefined) source = source.canvas;
  const W = Math.min(maxWidth, v.videoWidth);
  const H = Math.round(v.videoHeight * W / v.videoWidth);
  if (cv.width !== W) cv.width = W;
  if (cv.height !== H) cv.height = H;
  const began = performance.now();
  cx.clearRect(0, 0, W, H);
  cx.drawImage(source, 0, 0, W, H);
  const p = cx.getImageData(0, 0, W, H).data;
  workTiming.add(workTiming.notes.way ? 'drawGrab' : 'analysisGrab', began);
  return { W, H, p, scale: W / v.videoWidth };
}
function captureSprite(frame, position, time, capture) {
  const pixels = captureSpritePixels(frame, position, time, capture, { backgroundFrame });
  if (!pixels) return null;
  const { image: { data, width, height }, ...geometry } = pixels;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return { canvas, ...geometry };
}

$('csv').onclick = () => {
  if (!driveTrack) return;
  const header = 'time_s,x_px,y_px,heading_deg,travel_deg,drift_deg,speed_px_s,scale_speed_kmh,quality';
  const lengthMm = Number($('carLen').value);
  const rows = driveTrack.samples.map(row => [
    row.t, row.x, row.y, row.heading * 180 / Math.PI, row.travel * 180 / Math.PI,
    row.drift, row.speed, replayScaleKmh(row.speed / driveTrack.shape.length, lengthMm), row.quality,
  ].map(value => value === null ? '' : Number(value).toFixed(3)).join(','));
  download(new Blob([[header, ...rows].join('\n')], { type: 'text/csv' }), 'drift-dna.csv');
};
function downloadFromUrl(url, name) {
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
}

function download(blob, name) {
  if (blob instanceof Promise) {
    blob.then(image => download(image, name));
    return;
  }
  const url = URL.createObjectURL(blob);
  try {
    downloadFromUrl(url, name);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}
function paintAfterimages(ctx, time, opacity = 1, extent = 1) {
  const drawSprite = ({ sprite }, alpha) => {
    if (!sprite) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite.canvas, sprite.x - sprite.w / 2, sprite.y - sprite.h / 2, sprite.w, sprite.h);
  };
  ctx.save();
  if (isStrobeSelected()) {
    drawStrobe(time, (sample, alpha) => drawSprite(sample, alpha * opacity));
  } else if ($('visualMode').value === 'chase') {
    drawFollowers(time, sample => drawSprite(sample, .92 * opacity));
  } else {
    const step = 6 - Number($('trailDensity').value);
    const multiplier = Number($('trailLen').value) * .5 * extent;
    if (driveTrack && multiplier > 0) {
      const track = driveTrack;
      const limit = track.shape.length * multiplier;
      const samples = track.samples;
      const index = nearestSampleIndex(samples, time);
      let covered = 0, seen = 0;
      for (let i = index - 1; i >= 0; i--) {
        covered += Math.hypot(samples[i + 1].x - samples[i].x, samples[i + 1].y - samples[i].y);
        if (covered > limit) break;
        if (samples[i].sprite && ++seen % step === 0) drawSprite(samples[i], .72 * (1 - covered / limit) * opacity);
      }
    }
  }
  ctx.restore();
}

function paintIntroOverlay(ctx, elapsed) {
  if (!introOverlay) return;
  const alpha = Math.max(0, 1 - (elapsed ?? (performance.now() - introOverlay.start)) / introOverlay.duration);
  if (!alpha) {
    releaseIntroOverlay();
    return;
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(introOverlay.card, 0, 0);
  ctx.restore();
}

function releaseIntroOverlay() {
  releaseCanvas(introOverlay?.card);
  introOverlay = null;
}
$('trailLen').oninput = event => {
  setUiText($('trailLenVal'), 'carLengths', event.target.value);
  draw();
};
$('trailDensity').oninput = event => {
  const labels = ['veryFaint', 'quiteFaint', 'faint', 'normal', 'dense', 'sequence'];
  setUiText($('trailDensityVal'), labels[event.target.value]);
  draw();
};
$('chaseDist').oninput = event => {
  setUiText($('chaseDistVal'), 'interval', (Number(event.target.value) / 10).toFixed(1));
  draw();
};
$('chaseCount').oninput = event => {
  setUiText($('chaseCountVal'), 'cars', event.target.value);
  draw();
};
const smokeColor = $('smokeColor');
const smokeAmountInput = $('smokeAmount');
const smokeAmountLevels = [
  ['minimum', .45], ['less', .70], ['normal', 1], ['more', 1.28], ['muchMore', 1.58],
  ['maximum', 1.58 * 1.5],
];
let smokeAmount;

function updateSmokeAmount() {
  const max = smokeAmountLevels.length - (smokeColor.value === 'dust' ? 1 : 0);
  smokeAmountInput.max = max;
  const level = Math.min(Number(smokeAmountInput.value), max);
  smokeAmountInput.value = String(level);
  const [label, amount] = smokeAmountLevels[level - 1];
  const amountLabel = level === max ? 'maximum' : label;
  smokeAmount = amount;
  bindUiText(smokeAmountInput, () => smokeAmountInput.setAttribute('aria-valuetext', uiText(amountLabel)));
  setUiText($('smokeAmountVal'), amountLabel);
}
smokeAmountInput.oninput = updateSmokeAmount;
updateSmokeAmount();

function showActiveEffect() {
  const mode = $('visualMode').value;
  const effect = mode === 'auto' ? (smokeColor.value === 'dust' ? 'dust' : 'whiteSmoke') : mode;
  setUiText($('activeEffect'), effect);
  setUiText($('analyzeLabel'), mode === 'shift' ? 'shiftMake' : outputUrl ? 'remake' : 'create');
  bindUiText($('analyzeEffect'), () => { $('analyzeEffect').textContent = mode === 'shift' ? uiText(effect) : uiText('createWith', uiText(effect)); });
}
smokeColor.onchange = () => {
  updateSmokeAmount();
  showActiveEffect();
};

const smokeSensitivityLevels = [
  ['hardest', 23], ['harder', 19], ['normal', 14], ['easier', 10], ['easiest', 7],
];
const smokeSensitivity = $('smokeSensitivity');
let smokeStartAngle = smokeSensitivityLevels[Number(smokeSensitivity.value) - 1][1];
smokeSensitivity.oninput = () => {
  const [label, startAngle] = smokeSensitivityLevels[Number(smokeSensitivity.value) - 1];
  smokeStartAngle = startAngle;
  bindUiText(smokeSensitivity, () => smokeSensitivity.setAttribute('aria-valuetext', uiText(label)));
  setUiText($('smokeSensitivityVal'), label);
};

const visualModes = ['auto', 'trail', 'strobe', 'chase', 'shift'];
function selectVisualMode(mode) {
  if (isExporting() && (mode === 'shift' || $('visualMode').value === 'shift')) return;
  $('visualMode').value = mode;
  if (mode === 'shift') $('driveReplay').syncCarTabs?.();
  for (const key of visualModes) {
    const selected = key === mode;
    const tab = $(key + 'Tab');
    tab.setAttribute('aria-selected', String(selected));
    if (key !== 'shift') $(key + 'QuickEffect').setAttribute('aria-pressed', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $(key + 'Settings').classList.toggle('hidden', !selected);
  }
  showActiveEffect();
  draw();
}

for (const [index, key] of visualModes.entries()) {
  if (key !== 'shift') $(key + 'QuickEffect').onclick = () => {
    $('effectDetails').open = true;
    selectVisualMode(key);
  };
  const tab = $(key + 'Tab');
  tab.onclick = () => selectVisualMode(key);
  tab.onkeydown = event => {
    let target;
    if (event.key === 'Home') target = visualModes[0];
    else if (event.key === 'End') target = visualModes[visualModes.length - 1];
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      target = visualModes[(index + direction + visualModes.length) % visualModes.length];
    } else return;
    event.preventDefault();
    selectVisualMode(target);
    $(target + 'Tab').focus();
  };
}
$('visualMode').onchange = event => selectVisualMode(event.target.value);
showActiveEffect();
$('autoZoom').onchange = () => draw();
$('strobeLen').oninput = event => {
  setUiText($('strobeLenVal'), 'carLengths', event.target.value);
  draw();
};
$('strobeTime').oninput = event => {
  setUiText($('strobeTimeVal'), 'seconds', Number(event.target.value));
  draw();
};
selectVisualMode($('visualMode').value);

const editEffectSliders = ['trailLen', 'trailDensity', 'strobeLen', 'strobeTime', 'chaseCount', 'chaseDist',
  'smokeAmount', 'smokeSensitivity'];

let directShiftSettings = null;
function readEditEffects() {
  return {
    shift: directShiftSettings,
    mode: $('visualMode').value,
    smokeColor: smokeColor.value,
    autoZoom: isAutoZoomEnabled(),
    onboardCuts: $('onboardCuts').checked,
    onboardWipe: $('onboardWipe').checked,
    replayCarSize: Number($('replayCarSize').value),
    replayCarSizeChosen: driveReplayViewer.isCarSizeChosen(),
    replayCarType: $('replayCarType').value,
    replayPaintId: $('driveReplay').paintId ?? null,
    replayRealColor: $('replayRealColor').checked,
    replayCarLights: $('replayCarLights').checked,
    replayBackdrop: $('replayBackdrop').value,
    sliders: Object.fromEntries(editEffectSliders.map(id => [id, $(id).value])),
  };
}

const defaultEditEffects = readEditEffects();

function applyEditEffects(effects) {
  directShiftSettings = effects.shift?.autoScale ? effects.shift : null;
  smokeColor.value = effects.smokeColor;
  updateSmokeAmount();
  for (const id of editEffectSliders) {
    const input = $(id);
    input.value = effects.sliders[id];
    input.oninput({ target: input });
  }
  $('autoZoom').checked = effects.autoZoom;
  $('onboardCuts').checked = effects.onboardCuts ?? true;
  $('onboardWipe').checked = effects.onboardWipe ?? true;
  // Edits saved before sizes were measured count as chosen only if moved from 100%.
  const sizeChosen = effects.replayCarSizeChosen ?? effects.replayCarSize !== 100;
  driveReplayViewer.setCarSize(sizeChosen ? effects.replayCarSize : null);
  // Old edits also stored the default sedan. Only non-default settings prove a choice.
  const legacyPaint = effects.replayRealColor ? 'original' :
    effects.replayCarType && effects.replayCarType !== 'sedan' ? 'auto' : null;
  $('driveReplay').restorePaint?.(effects.replayPaintId ?? legacyPaint);
  driveReplayViewer.setCarType(effects.replayCarType);
  driveReplayViewer.setRealColor(effects.replayRealColor ?? false);
  driveReplayViewer.setLights(effects.replayCarLights ?? true);
  driveReplayViewer.setBackdrop(effects.replayBackdrop);
  selectVisualMode(effects.mode);
}
$('png').onclick=()=>{let c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;let z=c.getContext('2d');z.drawImage(v,0,0);paintAfterimages(z,v.currentTime);download(new Promise(r=>c.toBlob(r,'image/png')),'drift-afterimage.png')};
function resetOutput() {
  $('driveReplay').dismissShift?.();
  driveReplayViewer.setCourse(null);
  replayClock.pause();
  replayClock.removeAttribute('src');
  replayClock.load();
  URL.revokeObjectURL(replayClockUrl);
  replayClockUrl = null;
  forgetReplayVideo();
  outputSourceStart = 0;
  preparedMp4 = null;
  outputPoster = '';
  updateOutputDiagnostics = null;
  setOutputDirectionsVisible(false);
  releaseCanvas(outputVectors);
  outputDriveStart = 0;
  const diagnostics = $('outputDiagnostics');
  for (const canvas of diagnostics.querySelectorAll('canvas')) releaseCanvas(canvas);
  diagnostics.replaceChildren();
  $('outputPreview').hidden = true;
  setUiText($('outputPreviewStatus'), '');
  if (!outputUrl) return;
  const previousUrl = outputUrl;
  outputUrl = null;
  outputVideo.pause();
  outputVideo.removeAttribute('poster');
  outputVideo.removeAttribute('src');
  outputVideo.load();
  URL.revokeObjectURL(previousUrl);
}

function replaySmokeSettings() {
  return isAutoSelected()
    ? { amount: smokeAmount, startAngle: smokeStartAngle, dust: smokeColor.value === 'dust' } : null;
}

function showOutputPreview() {
  outputUrl = URL.createObjectURL(preparedMp4);
  if (outputPoster) outputVideo.poster = outputPoster;
  outputPoster = '';
  outputVideo.src = outputUrl;
  $('outputPreview').hidden = false;
  const loadCourse = configureReplay(false);
  updateOutputDiagnostics = liveTimeline?.mountReplay($('outputDiagnostics'), paintOutputDirections, setOutputDirectionsVisible, loadCourse);
  syncOutputDiagnostics();
}

function configureReplay(direct) {
  let loadCourse;
  if (driveTrack?.samples.length > 1) {
    const { samples } = driveTrack;
    const car = selectedCar, projection = groundProjection;
    const { videoWidth, videoHeight, duration } = v;
    let course = driveTrack.replayCourse;
    loadCourse = () => {
      if (course === undefined) {
        course = createReplayCourse(samples, projection, car, videoWidth, videoHeight, duration);
        if (course) course.lengthMm = Number($('carLen').value);
      }
      return course;
    };
    const file = activeEdit?.file, background = cachedBackground?.frame, tilt = Number($('groundAngle').value);
    const { signal } = videoSource;
    const loadLivery = model => {
      const drive = loadCourse();
      if (!file || !drive) return null;
      if (!replayLiveries.has(drive)) replayLiveries.set(drive, new Map());
      const readings = replayLiveries.get(drive);
      if (!readings.has(model)) {
        const reading = readReplayLivery({ file, samples, course: drive, projection, tilt, background, model, signal })
          .catch(error => {
            if (signal?.aborted) throw error;
            return null;
          })
          .then(image => {
            signal?.throwIfAborted();
            return image ?? replayCutoutLivery(car);
          });
        readings.set(model, reading);
        reading.catch(() => readings.delete(model));
      }
      return readings.get(model);
    };
    const original = file ?? $('file').files[0];
    if (direct || (replayUnlocked && original)) {
      if (!direct) replayClock.src = replayClockUrl = URL.createObjectURL(original);
      driveReplayViewer.setCourse(loadCourse, background, replaySmokeSettings(), loadLivery);
    }
  }
  return loadCourse;
}

function syncOutputDiagnostics() {
  updateOutputDiagnostics?.(outputVideo.currentTime - outputDriveStart);
}

function paintOutputDirections(directions) {
  const { width, height } = outputVideo.getBoundingClientRect();
  if (!width || !height || !outputVideo.videoWidth || !outputVideo.videoHeight) return;
  const pixelWidth = Math.round(width * devicePixelRatio), pixelHeight = Math.round(height * devicePixelRatio);
  if (outputVectors.width !== pixelWidth || outputVectors.height !== pixelHeight) {
    outputVectors.width = pixelWidth;
    outputVectors.height = pixelHeight;
  }
  outputVectorContext.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  outputVectorContext.clearRect(0, 0, width, height);
  paintTrackingVectors(outputVectorContext, directions, width / outputVideo.videoWidth, height / outputVideo.videoHeight);
}

function queueOutputVectorFrame() {
  if (outputVectors.hidden || outputVideo.paused || outputVectorFrame !== null || !outputVideo.requestVideoFrameCallback) return;
  outputVectorFrame = outputVideo.requestVideoFrameCallback((_now, { mediaTime }) => {
    outputVectorFrame = null;
    updateOutputDiagnostics?.(mediaTime - outputDriveStart);
    queueOutputVectorFrame();
  });
}

function cancelOutputVectorFrame() {
  if (outputVectorFrame === null) return;
  outputVideo.cancelVideoFrameCallback(outputVectorFrame);
  outputVectorFrame = null;
}

function setOutputDirectionsVisible(visible) {
  outputVectors.hidden = !visible;
  if (visible) {
    syncOutputDiagnostics();
    queueOutputVectorFrame();
  } else {
    cancelOutputVectorFrame();
  }
}

outputVideo.onloadedmetadata = outputVideo.ontimeupdate =
  outputVideo.onseeking = outputVideo.onseeked = outputVideo.onended = syncOutputDiagnostics;
outputVideo.onplay = () => {
  replayClock.pause();
  queueOutputVectorFrame();
};
outputVideo.onpause = cancelOutputVectorFrame;
new ResizeObserver(syncOutputDiagnostics).observe(outputVideo);

outputVideo.onerror = () => {
  if (outputUrl && outputVideo.error) {
    setUiText($('outputPreviewStatus'), 'previewFailed');
  }
};

$('returnToOutput').onclick = showCompletedVideo;

function showCompletedVideo() {
  if (!outputUrl) return;
  showingOutput = true;
  ready();
  syncOutputDiagnostics();
  $('outputPreview').focus({ preventScroll: true });
  scrollToPreview($('outputPreview'));
}

$('adjustOutput').onclick = () => {
  if (!outputUrl) return;
  outputVideo.pause();
  replayClock.pause();
  showingOutput = false;
  state('adjustHelp');
  ready();
  size();
  $('analyze').focus({ preventScroll: true });
  scrollToPreview($('box'));
};

function usesMobileSaveMenu() {
  return navigator.userAgentData?.mobile || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

$('webm').onclick = async () => {
  const url = outputUrl;
  if (!url || $('webm').disabled) return;
  const status = $('saveStatus');
  setUiText(status, '');

  if (usesMobileSaveMenu() && navigator.share && navigator.canShare) {
    const file = new File([preparedMp4], outputFilename, { type: 'video/mp4' });
    const data = { files: [file] };
    if (navigator.canShare(data)) {
      sharingOutputUrl = url;
      ready();
      setUiText(status, 'chooseSavePlace');
      try {
        await navigator.share(data);
        if (outputUrl === url) setUiText(status, 'checkSaved');
        return;
      } catch (error) {
        if (outputUrl !== url) return;
        if (error.name === 'AbortError') {
          setUiText(status, '');
          return;
        }
      } finally {
        if (sharingOutputUrl === url) sharingOutputUrl = null;
        ready();
      }
    }
  }

  downloadFromUrl(url, outputFilename);
  setUiText(status, 'downloadStarted');
};

function updateCarEffects(track, sample) {
  const { motion, director, smoke, samples } = track;
  motion.update(sample, sample.trackingValid);
  director?.update(sample, motion, samples, {
    zoomEnabled: isAutoZoomEnabled(),
    canStartZoom: cameraSchedule?.canStartClose(sample.t),
  });
  smoke.update(samples, motion.angle, motion.length, sample.trackingValid,
    isAutoSelected() && motion.driveStartedAt !== null, smokeAmount, smokeStartAngle, smokeColor.value === 'dust');
}

function createDriveTrack() {
  const { box, shape, heading } = selectedCar;
  return {
    box, shape, heading, samples: [], chase: [], spriteReleaseIndex: 0,
    strobe: { stamps: [], nextSlot: 1, expiredCount: 0 },
  };
}

function startDriveEffects(track) {
  const length = track.shape.length;
  cameraSchedule = new CameraSchedule(v.duration);
  Object.assign(track, {
    motion: new DriftMotion(length),
    director: new AutoDirector(length, v.videoWidth, v.videoHeight),
    smoke: new DriftSmoke(),
  });
  driveTrack = track;
}

function createDriveTracker(interval, { analysisOnly = false, measureImageRotation = false } = {}) {
  const track = createDriveTrack();
  const { shape, heading } = track;
  if (!analysisOnly) startDriveEffects(track);
  const observeCar = createCarObserver(track, interval);
  const filterDriftAngle = createDriftAngleFilter();
  const startFromObservedHeading = selectionPath.length > 0;
  const measureOrientation = createCarOrientation(startFromObservedHeading ? undefined : heading);
  const measureGroundOrientation = groundProjection
    ? createGroundOrientation(groundProjection, selectedCar, startFromObservedHeading) : null;
  let rotationLength = shape.length;
  if (measureImageRotation && groundProjection) {
    const x = track.box.x + track.box.w / 2, y = track.box.y + track.box.h / 2;
    const halfX = Math.cos(heading) * shape.length / 2, halfY = Math.sin(heading) * shape.length / 2;
    const nose = groundProjection.toGround(x + halfX, y + halfY), tail = groundProjection.toGround(x - halfX, y - halfY);
    rotationLength = (selectedCar.groundRectangle?.usable && selectedCar.groundRectangle.length) ||
      (nose && tail ? Math.hypot(nose.x - tail.x, nose.y - tail.y) : 0);
  }

  return (time, source) => {
    const frame = grab(640, source);
    track.lastAnalyzedAt = time;
    const beforeAnchor = selectionPath.length > 0 && time <= selectedCar.time + interval;
    const position = beforeAnchor ? selectionPositionAt(selectionPath, time) : null;
    const finding = performance.now();
    const observed = observeCar(frame, position);
    if (analysisOnly) workTiming.add('analysisFind', finding);
    const nearPosition = position && observed && Math.hypot(observed.x - position.x, observed.y - position.y) < shape.length * .3;
    // Reverse positions guide the forward detector wherever available. A gap in that guide
    // should not discard a position the forward detector actually found.
    const car = position && !nearPosition ? position : observed;
    if (!car) {
      track.driftReading = filterDriftAngle(time, null);
      if (analysisOnly) return { reading: track.driftReading, sample: null };
      return;
    }
    const carLength = track.shape.length;
    const previous = track.samples.at(-1);
    const priorHeading = previous?.heading ?? track.heading;
    const capturePosition = { x: car.x, y: car.y, heading: position?.heading ?? priorHeading };
    const sprite = analysisOnly
      ? captureSpritePixels(frame, capturePosition, time, track, { backgroundFrame, maskOnly: true })
      : captureSprite(frame, capturePosition, time, track);
    const detected = fitCarRectangle(sprite, track.mask, carLength);
    const rectangle = detected?.usable ? detected : null;
    const orientationRectangle = detected?.apparentLength !== undefined ? detected : null;
    const center = rectangle ?? car;
    const elapsed = previous ? time - previous.t : interval;
    const measuredTravel = measureTravel(track.samples, time, center, carLength);
    const corrected = measureGroundOrientation?.(sprite, track.mask, center, time);
    const pose = corrected ?? measureOrientation(orientationRectangle, measuredTravel, time);
    const heading = pose.heading ?? priorHeading;
    const { frontValid } = pose;
    const dx = previous ? center.x - previous.x : 0;
    const dy = previous ? center.y - previous.y : 0;
    const vx = dx / elapsed, vy = dy / elapsed;
    const speed = Math.hypot(vx, vy);
    const previewTravel = corrected?.travel ?? measuredTravel;
    const travel = previewTravel ?? previous?.travel ?? heading;
    const pathDistance = (previous?.pathDistance ?? 0) + Math.hypot(dx, dy);
    const trackingValid = sprite !== null && previewTravel !== undefined;
    track.driftReading = filterDriftAngle(time, trackingValid ? pose.drift : null);
    const drift = trackingValid ? track.driftReading.angle : null;
    const geometry = corrected ? corrected.angleGeometry : {
      x: center.x, y: center.y, length: detected?.apparentLength ?? carLength,
      aspectRatio: detected && detected.length / detected.breadth, axis: orientationRectangle?.heading, travel: measuredTravel,
    };
    const angleObservation = sprite && geometry ? {
      x: geometry.x, y: geometry.y, length: geometry.length,
      aspectRatio: geometry.aspectRatio,
      axis: Number.isFinite(geometry.axis) ? toDegrees(geometry.axis) : null,
      travel: Number.isFinite(geometry.travel) ? toDegrees(geometry.travel) : null,
      frontMeasured: pose.frontMeasured,
      raw: Number.isFinite(geometry.axis) && Number.isFinite(pose.drift) ? pose.drift : null,
      stopped: geometry.travel === undefined && previous !== undefined && elapsed <= .18 && speed <= Math.max(9, carLength * .45),
    } : null;
    const inFrame = center.x >= 0 && center.x < v.videoWidth && center.y >= 0 && center.y < v.videoHeight;
    const zoomValid = detected?.apparentLength !== undefined && inFrame;
    let detectedRectangle = detected;
    if (corrected) {
      if (corrected.corners) detectedRectangle = { corners: corrected.corners, frame: corrected.frame, orientationCandidate: true };
      else if (detected) detectedRectangle = { ...detected, orientationCandidate: false };
    }
    const sample = { index: track.samples.length, t: time, x: center.x, y: center.y, heading, travel, speed, pathDistance, drift,
      quality: car.n, vx, vy, sprite: analysisOnly ? null : sprite, frontValid, travelValid: previewTravel !== undefined,
      trackingValid, apparentLength: detected?.apparentLength, detectedRectangle, zoomValid, angleObservation };
    track.samples.push(sample);
    if (analysisOnly) {
      const patching = performance.now();
      const rotationPatch = measureImageRotation && inFrame && !angleObservation?.stopped
        ? captureRotationPatch(frame, track.mask, angleObservation, groundProjection, rotationLength) : null;
      workTiming.add('analysisPatch', patching);
      return { reading: track.driftReading, sample, capturePosition, rotationPatch };
    }
    updateCarEffects(track, sample);
    if (sprite) track.chase.push(sample);
  };
}

const workStages = { prepare: 'workStagePrepare', draw: 'workStageDraw' };

function showWorkProgress(message, value = null, stage = 'prepare', from = 0, to = 100) {
  const panel = $('analysisProgress');
  if (stage !== workStage) {
    if (stage === 'prepare') workProgressPosition = 0;
    const visibleStage = stage === 'finish' ? 'draw' : stage;
    for (const [name, id] of Object.entries(workStages)) {
      if (name === visibleStage) $(id).setAttribute('aria-current', 'step');
      else $(id).removeAttribute('aria-current');
    }
    panel.setAttribute('data-stage', stage);
    workStage = stage;
    if (stage === 'prepare' && preparationPreview) draw();
  }
  setUiText($('workProgressLabel'), message);
  const bar = $('analysisProgressBar');
  const percent = $('analysisProgressPercent');
  const position = stage === 'prepare' ? from + (to - from) * (value ?? 0) / 100
    : stage === 'draw' ? 100 + (value ?? 0) : 200;
  workProgressPosition = Math.max(workProgressPosition, position);
  bar.value = workProgressPosition;
  bindUiText(bar, () => bar.setAttribute('aria-valuetext', value === null ? uiText(message) : `${uiText(message)} ${value}%`));
  percent.hidden = value === null;
  if (value !== null) percent.textContent = `${value}%`;
  $('drawingEffect').hidden = stage !== 'draw';
  panel.hidden = false;
}

// Opened with ?timing, the page shows where the time of making a video went, to find what is slow on a phone.
const workTiming = {
  on: /[?&]timing\b/.test(globalThis.location?.search ?? ''),
  ms: {}, notes: {},
  reset() { this.ms = {}; this.notes = {}; },
  add(name, since) { this.ms[name] = (this.ms[name] ?? 0) + performance.now() - since; },
  show() {
    const panel = $('workTiming');
    if (!this.on || !panel) return;
    const frames = this.notes.frames || 1;
    const each = name => name in this.ms ? `${name} ${(this.ms[name] / frames).toFixed(1)}` : '';
    panel.textContent = [
      Object.entries(this.notes).map(([name, value]) => `${name} ${value}`).join(' / '),
      Object.entries(this.ms).map(([name, value]) => `${name} ${Math.round(value)}ms`).join(' / '),
      `ms per frame: ${['read', 'wait', 'track', 'paint', 'write', 'draw'].map(each).filter(Boolean).join(' / ')}`,
    ].join('\n');
    panel.hidden = false;
  },
};

async function analyzeSourceFrames(session, frameCount, rate) {
  const width = Math.min(640, v.videoWidth);
  const height = Math.round(v.videoHeight * width / v.videoWidth);
  const trackFrame = createDriveTracker(1 / rate, { analysisOnly: true, measureImageRotation: true });
  const frames = new Map();
  const patches = [];
  let index = 0, lastTimestamp;
  let nextProgressAt = performance.now();
  showWorkProgress('trackingCar', 0, 'prepare', 50, 96);
  for await (const decoded of session.frames(frameCount, { picture: { width, height }, canvas: false })) {
    if (decoded && decoded.timestamp !== lastTimestamp) {
      lastTimestamp = decoded.timestamp;
      const tracked = performance.now();
      const { rotationPatch, ...entry } = trackFrame(index / rate, decoded);
      workTiming.add('analysisTrack', tracked);
      patches.push(rotationPatch);
      frames.set(index, entry);
    }
    index++;
    const now = performance.now();
    if (now >= nextProgressAt) {
      showWorkProgress('trackingCar', Math.min(99, Math.round(index / frameCount * 100)), 'prepare', 50, 96);
      nextProgressAt = now + 100;
      // Yield for status painting, without waiting for source playback time.
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  if (index !== frameCount || !frames.size) throw new Error('Input ended before analysis finished');
  const observations = Array.from(frames, ([index, entry]) => ({ t: index / rate, observation: entry.sample?.angleObservation }));
  const corrections = refineFrontWithImageRotation(observations, analyzeDriftDirections(observations), patches);
  let analysisIndex = 0;
  for (const entry of frames.values()) {
    entry.correction = corrections[analysisIndex];
    analysisIndex++;
  }
  return frames;
}

async function getDriveAnalysis(file, session, frameCount, rate) {
  const tilt = Number($('groundAngle').value) || 0;
  const { sourceStart } = session;
  const cached = cachedDriveAnalysis;
  if (cached && cached.file === file && cached.car === selectedCar && cached.tilt === tilt &&
      cached.frameCount === frameCount && cached.rate === rate && cached.sourceStart === sourceStart) {
    workTiming.notes.analysis = 'kept';
    return cached.frames;
  }
  cachedDriveAnalysis = null;
  const car = selectedCar;
  const key = driveAnalysisKey(car, tilt, frameCount, rate, sourceStart);
  const previous = activeEdit?.file === file ? activeEdit.previous?.analysis : null;
  const began = performance.now();
  const frames = previous?.version === historyAnalysisVersion && previous.key === key && previous.frames?.size
    ? previous.frames : await analyzeSourceFrames(session, frameCount, rate);
  workTiming.add('analysis', began);
  if (frames === previous?.frames) workTiming.notes.analysis = 'kept';
  // These entries contain tracking and effect inputs without decoded images or sprites.
  cachedDriveAnalysis = { file, car, tilt, frameCount, rate, sourceStart, frames };
  return frames;
}

function driveAnalysisKey(car, tilt, frameCount, rate, sourceStart) {
  const { box, shape, heading, time, groundRectangle } = car;
  const orientation = groundRectangle?.usable ? [groundRectangle.heading, groundRectangle.length] : null;
  return JSON.stringify([time, box.x, box.y, box.w, box.h, shape.length, shape.breadth, heading,
    orientation, tilt, frameCount, rate, sourceStart]);
}

function rememberFinishedEdit(file) {
  const edit = activeEdit;
  if (edit?.file !== file) return;
  const car = selectedCar;
  const { time, box, shape, heading, mask, cropOrigin } = car;
  const { x, y, w, h } = car.sprite ?? {};
  const degrees = Number($('groundAngle').value) || 0;
  const cached = cachedDriveAnalysis;
  const analysis = cached?.file === file && cached.car === car && cached.tilt === degrees ? {
    version: historyAnalysisVersion,
    key: driveAnalysisKey(car, degrees, cached.frameCount, cached.rate, cached.sourceStart),
    frames: cached.frames,
  } : null;
  edit.finished = {
    width: v.videoWidth,
    height: v.videoHeight,
    selection: { time, box, shape, heading, mask, cropOrigin, sprite: car.sprite && { x, y, w, h } },
    tilt: { degrees, estimated: groundAngleEstimated, confirmed: groundAngleSet },
    marker: groundMarker,
    effects: readEditEffects(),
    analysis,
    background: cachedBackground?.file === file
      ? { version: historyBackgroundVersion, frame: cachedBackground.frame } : null,
  };
  saveFinishedEdit(edit);
}

function saveFinishedEdit(edit) {
  const { file, finished: record } = edit;
  const saving = Promise.resolve(pendingEditSaves.get(file.size))
    .then(() => editHistory.save(file, edit.id, record))
    .then(id => { if (id) edit.id = id; })
    .catch(error => console.warn('Could not save this edit locally:', error))
    .finally(() => { if (pendingEditSaves.get(file.size) === saving) pendingEditSaves.delete(file.size); });
  pendingEditSaves.set(file.size, saving);
  return saving;
}

function saveReplayChoice(choice) {
  const edit = activeEdit;
  const previous = edit?.finished?.effects;
  if (!previous || Object.entries(choice).every(([name, value]) => previous[name] === value)) return;
  edit.finished = { ...edit.finished, effects: { ...previous, ...choice } };
  return saveFinishedEdit(edit);
}

$('replayCarSize').onchange = () =>
  saveReplayChoice({ replayCarSize: Number($('replayCarSize').value), replayCarSizeChosen: true });
$('replayCarType').onchange = event => {
  driveReplayViewer.showCarType();
  if ($('driveReplay').rememberCar) return $('driveReplay').rememberCar();
  return saveReplayChoice({ replayCarType: event.target.value });
};
$('replayBackdrop').onchange = event => {
  driveReplayViewer.showBackdrop();
  return saveReplayChoice({ replayBackdrop: event.target.value });
};
$('replayCarLights').onchange = event => {
  driveReplayViewer.showLights();
  return saveReplayChoice({ replayCarLights: event.target.checked });
};
$('replayRealColor').onchange = event => {
  if ($('driveReplay').changeOriginal) return $('driveReplay').changeOriginal(event.target.checked);
  driveReplayViewer.showLivery();
  return saveReplayChoice({ replayRealColor: event.target.checked });
};

function createAnalyzedDriveReplay(frames, analysisOnly = false) {
  const track = createDriveTrack();
  const cached = cachedDriveAnalysis?.frames === frames ? cachedDriveAnalysis : null;
  let course = cached?.course;
  if (course === undefined) {
    const samples = [];
    for (const entry of frames.values()) {
      if (!entry.sample) continue;
      const sample = { ...entry.sample, replayAnalysis: entry.correction };
      if (entry.correction && 'headingBeforeImageRotation' in entry.correction) {
        sample.replayHeadingBefore = entry.correction.headingBeforeImageRotation;
      }
      samples.push(sample);
    }
    course = createReplayCourse(samples, groundProjection, selectedCar, v.videoWidth, v.videoHeight, v.duration);
    if (cached) cached.course = course;
  }
  track.replayCourse = course;
  if (analysisOnly) {
    for (const {sample} of frames.values()) {
      if (sample) track.samples.push({ ...sample, sprite:null,
        drift:course?.referenceReadings.get(sample.t)?.reference ?? null });
    }
    return track;
  }
  startDriveEffects(track);
  return (index, time, source) => {
    const entry = frames.get(index);
    if (!entry) return;
    track.lastAnalyzedAt = time;
    track.driftCorrection = entry.correction;
    const angle = course?.referenceReadings.get(time)?.reference ?? null;
    track.driftReading = { angle };
    if (!entry.sample) return;
    const sprite = entry.capturePosition ? captureSprite(grab(640, source), entry.capturePosition, time, track) : null;
    const sample = { ...entry.sample, sprite, drift: angle };
    if (entry.correction && sample.detectedRectangle && frontObservationIsAmbiguous(sample.angleObservation)) {
      sample.detectedRectangle = { ...sample.detectedRectangle, orientationCandidate: false };
    }
    track.samples.push(sample);
    updateCarEffects(track, sample);
    if (sprite) track.chase.push(sample);
  };
}

async function completeVideoExport(originalFile, driveStart, sourceStart = 0, cuts = []) {
  let message;
  if (!preparedMp4?.size || driveStart === undefined) {
    preparedMp4 = null;
    throw new Error('No recording of the source video');
  }
  outputDriveStart = driveStart;
  // Keep the video available even if the source audio format is unsupported.
  showWorkProgress('mixingAudio', null, 'finish');
  try {
    const withAudio = await DriftAudio.addOriginalAudio(
      preparedMp4, originalFile, driveStart, v.duration, sourceStart, cuts);
    if (withAudio) preparedMp4 = withAudio;
    message = withAudio ? 'withAudio' : 'noSourceAudio';
  } catch (error) {
    console.warn('Audio could not be added:', error);
    message = 'audioFailed';
  }
  return message;
}

// Draw at the speed of the video so that effects can be switched at the right moment.
function createFramePacer(rate) {
  const interval = 1000 / rate;
  let due, startedAt = -Infinity;
  return async () => {
    const now = performance.now();
    // Make up for slow frames a little at a time, and let go of a long pause instead of rushing through it.
    if (due === undefined || now - due > 500) due = now;
    const next = Math.max(due, startedAt + interval * .6);
    if (next > now) await new Promise(resolve => setTimeout(resolve, next - now));
    startedAt = performance.now();
    due += interval;
  };
}

function resetCameraTimeline() {
  liveTimeline = null;
  const section = $('cameraTimeline');
  section.hidden = true;
  section.open = false;
  section.classList.remove('has-tracking-cursor');
  const trackingPanel = section.querySelector('.trackingTimeline');
  trackingPanel.hidden = true;
  section.querySelector('.driveSummary').hidden = true;
  for (const canvas of section.querySelectorAll('canvas')) releaseCanvas(canvas);
}

// `course` is the 3D course of the drive about to be drawn, when it has one.
function startLiveCameraTimeline(course = null) {
  const section = $('cameraTimeline');
  section.hidden = false;
  const preview = $('box');
  const { top, bottom } = preview.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) scrollToPreview(preview, 'instant');
  liveTimeline = createCameraTimeline(section, v.duration, course);
  return liveTimeline;
}

function createDriveFrameRenderer(timeline = null, cutaway = null, previewRate = 15) {
  const labelWidths = new Map();
  const maxChaseDelay = Number($('chaseCount').max) * Number($('chaseDist').max) / 10;
  // The live preview can render just behind the frame being written.
  const imageRetention = {
    recentSeconds: Math.max(autoTrailHistorySeconds, maxChaseDelay) + strobeInterval,
    strobeSeconds: Number($('strobeTime').max) + strobeInterval,
    trailLengths: Number($('trailLen').max) * .5,
  };
  let nextPreviewAt = 0;
  let previousZoom = 1;

  return {
    prepare(time) {
      updateStrobeTrack(time);
      updateCameraWork(time);
      if (driveTrack) releaseExpiredTrackImages(driveTrack, time, imageRetention);
      const crop = zoomCropAt(time);
      const zoom = crop?.zoom ?? 1;
      const zoomChanged = zoom !== previousZoom;
      previousZoom = zoom;
      return { time, crop, zoomChanged, previewDue: zoomChanged || time + .0001 >= nextPreviewAt };
    },

    paintRecording(ctx, { time, crop, previewDue }, { source = v, copyPreview, introElapsed }) {
      // A cut from the car's cameras takes the place of the video, and the arrows over the video go with it.
      // In the corner the video is shown whole, so where the car is on the course can be seen from inside it.
      const paintVideo = (target, whole = false) => paintDriveFrame(target, time, { source, crop: whole ? null : crop });
      const cut = Boolean(cutaway?.paint(ctx, time, paintVideo));
      if (!cut) {
        paintVideo(ctx);
        cutaway?.paintWipe?.(ctx, time);
      }
      const previewPainted = copyPreview && previewDue;
      if (previewPainted) {
        // The recorded title and mode label stay off the live preview.
        drawRecordedPreview(ctx.canvas, crop, !cut);
        nextPreviewAt = time + 1 / previewRate;
      }
      paintIntroOverlay(ctx, introElapsed);
      if (!introOverlay) paintModeLabel(ctx, labelWidths);
      timeline?.record(time, crop, driveTrack, !cut);
      return previewPainted;
    },

    paintLivePreview(time) {
      draw(time);
      nextPreviewAt = time + 1 / previewRate;
    },
  };
}

async function exportFrameByFrame(originalFile) {
  const rate = Number($('rate').value);
  const canvas = document.createElement('canvas');
  canvas.width = v.videoWidth;
  canvas.height = v.videoHeight;
  let session, cutaway;
  try {
    session = await DriftAudio.openFrameExport(originalFile, canvas, rate);
    if (!session) return false;
    v.pause();
    frameExportInProgress = true;
    const ctx = canvas.getContext('2d');
    const frameCount = Math.max(1, Math.ceil(v.duration * rate - .000001));
    const progress = $('progress');
    const analysis = await getDriveAnalysis(originalFile, session, frameCount, rate);
    let trackDriveFrame = createAnalyzedDriveReplay(analysis);
    const paceFrame = createFramePacer(rate);
    const timeline = startLiveCameraTimeline(driveTrack?.replayCourse);
    // The cuts are decided here, so a later change would not reach this video.
    $('onboardCuts').disabled = $('onboardWipe').disabled = true;
    if ($('onboardCuts').checked || $('onboardWipe').checked) {
      cutaway = createReplayCutaway(driveTrack?.replayCourse, backgroundFrame, {
        carScale: driveReplayViewer.carScaleFor(driveTrack?.replayCourse), smoke: replaySmokeSettings(),
        cuts: $('onboardCuts').checked, wipe: $('onboardWipe').checked,
      });
      // Draw each view once now, because its first frame is slow enough to make the live preview stumble.
      for (const { start, end } of cutaway?.cuts ?? []) cutaway.paint(ctx, (start + end) / 2, () => {});
      cutaway?.paintWipe(ctx, 1);
    }
    const renderer = createDriveFrameRenderer(timeline, cutaway, rate);
    let outputIndex = 0;
    const animate = async (duration, _fps, paint) => {
      const frames = Math.ceil(duration * rate / 1000);
      if (!frames) paint(0);
      for (let i = 0; i < frames; i++) {
        paint(i === frames - 1 && i > 0 ? duration : i * 1000 / rate);
        await session.addFrame(outputIndex++);
      }
    };

    showWorkProgress('creatingVideo');
    const intro = prepareOutputIntro(canvas);
    await appendIntro(canvas, intro, animate);
    const driveStart = outputIndex / rate;
    let index = 0, nextProgressAt = 0;
    let source = null, picture = null;
    const smallWidth = Math.min(640, v.videoWidth);
    const small = { width: smallWidth, height: Math.round(v.videoHeight * smallWidth / v.videoWidth) };
    const drawBegan = performance.now();
    let mark = drawBegan;
    const lap = name => {
      workTiming.add(name, mark);
      mark = performance.now();
    };
    workTiming.notes.way = 'frames';
    for await (const sample of session.frames(frameCount, { picture: small })) {
      if (index >= frameCount) break;
      lap('read');
      await paceFrame();
      lap('wait');
      const time = index / rate;
      if (sample) {
        source = sample.canvas;
        picture = sample;
      }
      if (!source) throw new Error('No source video frame could be decoded');
      if (index === 0) showWorkProgress('drawingEffects', 0, 'draw');
      trackDriveFrame(index, time, picture);
      lap('track');
      const frame = renderer.prepare(time);
      renderer.paintRecording(ctx, frame, { source, copyPreview: true, introElapsed: time * 1000 });
      lap('paint');
      await session.addFrame(outputIndex++);
      lap('write');
      index++;
      if (time >= nextProgressAt) {
        showWorkProgress('drawingEffects', Math.round(index / frameCount * 100), 'draw');
        nextProgressAt = time + .2;
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    if (index !== frameCount) throw new Error('Input ended before all output frames were written');
    workTiming.add('draw', drawBegan);
    workTiming.notes.frames = frameCount;
    const finishBegan = performance.now();
    showWorkProgress('finishingVideo', null, 'finish');
    timeline.finish();
    trackDriveFrame = null;

    releaseIntroOverlay();
    await fadeTrailOut(canvas, rate, { source, animate, preview: false });
    releaseCanvas(source);
    await appendEndCard(canvas, animate);
    releaseAnalysisImages({ keepBackground: true });
    preparedMp4 = await session.finish();
    const sourceStart = outputSourceStart = session.sourceStart;
    await session.close();
    session = null;
    releaseCanvas(canvas);
    setUiText(progress, await completeVideoExport(originalFile, driveStart, sourceStart, cutaway?.cuts));
    workTiming.add('finish', finishBegan);
    return true;
  } finally {
    frameExportInProgress = false;
    cutaway?.dispose();
    releaseIntroOverlay();
    try {
      await session?.close();
    } finally {
      releaseCanvas(canvas);
    }
  }
}

async function analyzeAndExport(originalFile) {
  try {
    if (await exportFrameByFrame(originalFile)) return;
  } catch (error) {
    console.warn('Frame export failed, falling back to real-time recording:', error);
    workTiming.notes.failed = String(error?.message ?? error).slice(0, 80);
    preparedMp4 = null;
    resetCameraTimeline();
    releaseAnalysisImages({ keepBackground: true });
    driveTrack = null;
  }
  workTiming.notes.way = 'playback';
  const began = performance.now();
  await exportInRealTime(originalFile);
  workTiming.add('draw', began);
}

function openRealtimeRecorder(canvas, type, rate, openingFrame) {
  let stream, recorder;
  const chunks = [];
  function close() {
    try {
      if (recorder) {
        recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
        if (recorder.state !== 'inactive') recorder.stop();
      }
    } finally {
      recorder = null;
      stream?.getTracks().forEach(track => track.stop());
      stream = null;
      chunks.length = 0;
      releaseCanvas(canvas);
    }
  }

  try {
    const ctx = canvas.getContext('2d');
    if (openingFrame) ctx.drawImage(openingFrame, 0, 0);
    stream = canvas.captureStream(rate);
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16000000 });
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    const done = new Promise(resolve => {
      recorder.onstop = () => {
        const result = new Blob(chunks, { type: 'video/mp4' });
        chunks.length = 0;
        resolve(result);
      };
      recorder.onerror = () => resolve(null);
    });
    const startedAt = performance.now();
    recorder.start();
    return {
      canvas, ctx, startedAt, close,
      async finish() {
        if (recorder.state !== 'inactive') recorder.stop();
        let timeout;
        try {
          return await Promise.race([
            done,
            new Promise((_, reject) => {
              timeout = setTimeout(() => reject(new Error('MP4 recorder did not finish')), 15000);
            }),
          ]);
        } finally {
          clearTimeout(timeout);
        }
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}

async function exportInRealTime(originalFile) {
  $('onboardCuts').disabled = $('onboardWipe').disabled = true;
  showWorkProgress('creatingVideo');
  const rate = Number($('rate').value);
  const interval = 1 / rate;
  let trackDriveFrame = createDriveTracker(interval);
  const type = ['video/mp4;codecs=avc1.42E01E', 'video/mp4'].find(
    mimeType => window.MediaRecorder?.isTypeSupported(mimeType)
  );

  v.pause();
  await videoSource.seek(0);
  v.playbackRate = 1;

  let exporter;
  let driveStart;
  let lastSample = -Infinity;
  let nextProgressAt = 0;
  const timeline = startLiveCameraTimeline(driveTrack?.replayCourse);
  const renderer = createDriveFrameRenderer(timeline);
  let lastExportSlot = -1;
  let animationFrame;
  let removeListeners = () => {};

  try {
    if (type) {
      const canvas = document.createElement('canvas');
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      const intro = prepareOutputIntro(canvas);
      exporter = openRealtimeRecorder(canvas, type, rate, intro.card);
      await appendIntro(canvas, intro);
    }

    await new Promise((resolve, reject) => {
      const onError = () => reject(v.error || new Error('Video playback failed'));
      let playbackTimer;
      let lastTime = -1;
      const watchPlayback = () => {
        if (v.currentTime <= lastTime) return;
        lastTime = v.currentTime;
        clearTimeout(playbackTimer);
        playbackTimer = setTimeout(() => reject(new Error('Video playback stopped progressing')), 15000);
      };
      watchPlayback();
      v.addEventListener('ended', resolve, { once: true });
      v.addEventListener('error', onError, { once: true });
      v.addEventListener('timeupdate', watchPlayback);
      removeListeners = () => {
        clearTimeout(playbackTimer);
        v.removeEventListener('ended', resolve);
        v.removeEventListener('error', onError);
        v.removeEventListener('timeupdate', watchPlayback);
      };

      function nextFrame() {
        if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick);
        else animationFrame = requestAnimationFrame(tick);
      }

      function tick(_, metadata) {
        if (v.ended || v.paused) return;
        try {
          workTiming.notes.frames = (workTiming.notes.frames ?? 0) + 1;
          const time = metadata?.mediaTime ?? v.currentTime;
          const shouldTrack = time - lastSample >= interval * .85;
          if (shouldTrack) {
            trackDriveFrame(time, v);
            lastSample = time;
            if (time >= nextProgressAt) {
              showWorkProgress('drawingEffects', Math.round(time / v.duration * 100), 'draw');
              nextProgressAt = time + .2;
            }
          }
          const frame = renderer.prepare(time);
          const { crop, zoomChanged, previewDue } = frame;
          let previewPainted = false;
          // Multiple source frames can fall in the same recording slot (for example, 60 fps input).
          const exportSlot = Math.floor((time + .0001) * rate);
          if (exporter && exportSlot > lastExportSlot) {
            lastExportSlot = exportSlot;
            const now = performance.now();
            if (driveStart === undefined) {
              // Map source time zero onto the recorded canvas timeline.
              driveStart = Math.max(0, (now - exporter.startedAt) / 1000 - time);
              introOverlay.start = now;
            }
            previewPainted = renderer.paintRecording(exporter.ctx, frame, { copyPreview: Boolean(crop) });
          } else if (!exporter && shouldTrack) {
            timeline.record(time, crop, driveTrack);
          }
          if (!previewPainted && previewDue &&
              (shouldTrack || isStrobeSelected() || isAutoSelected() || crop || zoomChanged)) {
            renderer.paintLivePreview(time);
          }
          nextFrame();
        } catch (error) {
          reject(error);
        }
      }
      v.play().then(() => {
        if (v.paused || v.ended) return;
        nextFrame();
      }, reject);
    });
    removeListeners();
    showWorkProgress('finishingVideo', null, 'finish');
    trackDriveFrame = null;
    timeline.finish();

    let message = 'unsupportedExport';
    if (exporter) {
      releaseIntroOverlay();
      await fadeTrailOut(exporter.canvas, rate);
      await appendEndCard(exporter.canvas);
      releaseAnalysisImages();
      preparedMp4 = await exporter.finish();
      exporter.close();
      message = await completeVideoExport(originalFile, driveStart);
    }
    if (!exporter && isStrobeSelected()) {
      await animateFrames(strobeFinishDuration(), rate, elapsed => draw(v.duration, strobeFinishOpacity(elapsed)));
    }
    setUiText($('progress'), message);
    draw();
  } finally {
    removeListeners();
    cancelAnimationFrame(animationFrame);
    clearPendingVideoFrames();
    v.pause();
    releaseIntroOverlay();
    exporter?.close();
  }
}
function releaseCanvas(canvas) {
  if (canvas?.width || canvas?.height) canvas.width = canvas.height = 0;
}

function releaseSprite(sprite) {
  releaseCanvas(sprite?.canvas);
}

function releaseSelectedCar(car) {
  releaseSprite(car?.sprite);
  releaseSprite(car?.introSprite);
}

function releaseAnalysisImages({ keepBackground = false } = {}) {
  cameraSchedule = null;
  const track = driveTrack;
  if (track) {
    track.motion = track.director = track.smoke = track.mask = track.workspace = null;
    track.chase.length = track.strobe.stamps.length = 0;
    for (const row of track.samples) {
      releaseSprite(row.sprite);
      row.sprite = null;
    }
  }
  releaseSmokeTextures();
  if (!keepBackground) backgroundFrame = null;
  releaseCanvas(cv);
}
function medianByte(values, buckets) {
  // Narrow the byte range to the group containing the median, then count within it.
  buckets.fill(0);
  for (let i = 0; i < values.length; i++) buckets[values[i] >> 4]++;

  let rank = values.length >> 1;
  let group = 0;
  while (rank >= buckets[group]) rank -= buckets[group++];

  buckets.fill(0);
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if ((value >> 4) === group) buckets[value & 15]++;
  }
  let digit = 0;
  while (rank >= buckets[digit]) rank -= buckets[digit++];
  return group * 16 + digit;
}

function combineBackgroundFrames(frames) {
  const first = frames[0];
  const pixels = frames.map(frame => frame.p);
  const out = new Uint8ClampedArray(first.p.length);
  const noise = new Uint8Array(out.length / 4);
  const values = new Uint8Array(frames.length);
  const buckets = new Uint8Array(16);
  const abs = Math.abs;
  for (let k = 0; k < out.length; k += 4) {
    for (let channel = 0; channel < 3; channel++) {
      for (let i = 0; i < pixels.length; i++) values[i] = pixels[i][k + channel];
      out[k + channel] = medianByte(values, buckets);
    }
    const r = out[k], g = out[k + 1], b = out[k + 2];
    for (let i = 0; i < pixels.length; i++) {
      const p = pixels[i];
      const deviation = abs(p[k] - r) + abs(p[k + 1] - g) + abs(p[k + 2] - b);
      values[i] = deviation > 255 ? 255 : deviation;
    }
    noise[k / 4] = medianByte(values, buckets);
    out[k + 3] = 255;
  }
  return { W: first.W, H: first.H, p: out, noise, scale: first.scale };
}

async function buildBackground() {
  return videoSource.withRestoredPosition(async seek => {
    const frames = [];
    const count = 15;
    for (let i = 0; i < count; i++) {
      await seek(Math.min(v.duration - .001, v.duration * (i + .5) / count));
      frames.push(grab());
      showWorkProgress('preparingBackground', Math.round((i + 1) / count * 100), 'prepare', 0, 25);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    return combineBackgroundFrames(frames);
  });
}

async function backtrackSelection(car, background) {
  if (car.time <= .05) return [];
  const seed = { t: car.time, x: car.box.x + car.box.w / 2, y: car.box.y + car.box.h / 2, n: 0, heading: car.heading };
  const positions = [seed];
  const locate = createReverseCarSearch(seed, car, background);
  try {
    await videoSource.withRestoredPosition(async seek => {
      await seek(car.time);
      locate(grab(), car.time);
      let misses = 0;
      for (let index = 1; ; index++) {
        const time = Math.max(0, car.time - index * reverseSampleInterval);
        await seek(time);
        const point = locate(grab(), time);
        if (point) positions.push(point);
        misses = point ? 0 : misses + 1;
        if (index === 1 || index % 5 === 0) {
          showWorkProgress('checkingEarlierFrames', Math.round((1 - time / car.time) * 100), 'prepare', 25, 50);
        }
        // Without a recent car location, a moving background or another car can take over the search.
        if (time === 0 || misses >= 5) break;
      }
    });
  } catch (error) {
    console.warn('Could not trace the car before the selected frame:', error);
  }
  return positions.reverse();
}
function animateFrames(duration, fps, paint) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    function frame() {
      try {
        const elapsed = performance.now() - start;
        paint(elapsed);
        if (elapsed < duration) setTimeout(frame, 1000 / fps);
        else resolve();
      } catch (error) { reject(error); }
    }
    frame();
  });
}

async function fadeTrailOut(canvas, rate, { source = v, animate = animateFrames, preview = true } = {}) {
  const lead = document.createElement('canvas');
  lead.width = canvas.width;
  lead.height = canvas.height;
  try {
    lead.getContext('2d').drawImage(source, 0, 0);
    const ctx = canvas.getContext('2d');
    if (isAutoSelected()) {
      await animate(strobeEndFadeMs, rate, elapsed => {
        const opacity = strobeFinishOpacity(elapsed);
        paintDriveFrame(ctx, v.duration, { source: lead, opacity, crop: null });
        if (preview) draw(v.duration, opacity);
      });
      return;
    }
    const duration = isStrobeSelected() ? strobeFinishDuration() : 1320;
    await animate(duration, rate, elapsed => {
      ctx.drawImage(lead, 0, 0);
      if (isStrobeSelected()) {
        const opacity = strobeFinishOpacity(elapsed);
        paintAfterimages(ctx, v.duration, opacity);
        if (preview) draw(v.duration, opacity);
      } else {
        paintAfterimages(ctx, v.duration, 1, 1 - Math.min(1, elapsed / 900));
      }
    });
  } finally { releaseCanvas(lead); }
}
function paintModeLabel(ctx, labelWidths) {
  const mode = $('visualMode').value;
  const label = uiText(mode === 'auto' ? 'smoke' : mode);
  if (!label) return;
  const { width, height } = ctx.canvas;
  const size = Math.min(width, height);
  const fontSize = Math.max(10, Math.round(size * .032));
  const inset = Math.max(6, Math.round(size * .027));
  const padding = fontSize * .6;
  const labelHeight = fontSize * 1.65;
  ctx.save();
  ctx.font = `600 ${fontSize}px system-ui, sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  let textWidth = labelWidths.get(label);
  if (textWidth === undefined) {
    textWidth = ctx.measureText(label).width;
    labelWidths.set(label, textWidth);
  }
  const labelWidth = textWidth + 2 * padding;
  ctx.fillStyle = 'rgba(251, 248, 239, .88)';
  ctx.fillRect(width - inset - labelWidth, inset, labelWidth, labelHeight);
  ctx.fillStyle = '#262925';
  ctx.fillText(label, width - inset - padding, inset + labelHeight / 2);
  ctx.restore();
}

function paintEndTitle(ctx, width, height) {
  const fontSize = Math.max(28, width * .034);
  const logoWidth = Math.min(width * .32, height * .68);
  const logoHeight = cardWordmark ? logoWidth * cardWordmark.height / cardWordmark.width : fontSize;
  ctx.save();
  ctx.translate(width / 2, height * .93 - logoHeight / 2);
  ctx.save();
  ctx.scale(logoWidth * .88, logoHeight * 1.45);
  const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(.58, '#fff');
  fade.addColorStop(.78, 'rgba(255,255,255,.68)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  if (cardWordmark) {
    ctx.drawImage(cardWordmark, -logoWidth / 2, -logoHeight / 2, logoWidth, logoHeight);
  } else {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = handTitleFont(fontSize);
    ctx.fillStyle = '#112f39';
    ctx.fillText('DRIFT ECHO', 0, 0, logoWidth);
  }
  ctx.restore();
}
function createEndTrail(canvas, samples, course) {
  const trail = document.createElement('canvas');
  trail.width = canvas.width;
  trail.height = canvas.height;
  const ctx = trail.getContext('2d');
  ctx.globalCompositeOperation = 'multiply';

  let index = 0;
  while (index < samples.length && !samples[index].sprite) index += endTrailStride;
  const first = index;
  const firstTime = samples[index]?.t;
  let last = Math.floor((samples.length - 1) / endTrailStride) * endTrailStride;
  while (last >= index && !samples[last].sprite) last -= endTrailStride;
  const lastTime = samples[last]?.t;
  let previousUnfold = 0;

  return {
    canvas: trail,
    paint(progress, unfold) {
      if (firstTime === undefined) return;
      if (unfold !== previousUnfold) {
        ctx.clearRect(0, 0, trail.width, trail.height);
        index = first;
        previousUnfold = unfold;
      }
      const time = progress >= 1 ? lastTime : firstTime + (lastTime - firstTime) * progress;
      while (index < samples.length && samples[index].t <= time) {
        const { sprite } = samples[index];
        if (sprite) {
          ctx.globalAlpha = .15 + .24 * index / samples.length;
          const target = unfold > 0 ? course.get(index) : null;
          if (target) {
            const { x, y, a, b, c, d } = target;
            ctx.save();
            ctx.transform(1 + (a - 1) * unfold, b * unfold, c * unfold, 1 + (d - 1) * unfold,
              sprite.x + (x - sprite.x) * unfold, sprite.y + (y - sprite.y) * unfold);
            ctx.drawImage(sprite.canvas, -sprite.w / 2, -sprite.h / 2, sprite.w, sprite.h);
            ctx.restore();
          } else if (unfold < 1) {
            ctx.globalAlpha *= 1 - unfold;
            ctx.drawImage(sprite.canvas, sprite.x - sprite.w / 2, sprite.y - sprite.h / 2, sprite.w, sprite.h);
          }
        }
        index += endTrailStride;
      }
    },
  };
}

function createEndCourse(canvas, samples, projection) {
  const { width, height } = canvas;
  const points = [];
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  let previousTime = -Infinity;
  let hasLine = false;
  for (const [index, { x, y, t, trackingValid, angleObservation }] of samples.entries()) {
    if (!trackingValid || x < 0 || x > width || y < 0 || y > height) continue;
    const floor = projection ? (angleObservation ?? projection.toGround(x, y)) : { x, y };
    if (!floor || !Number.isFinite(floor.x) || !Number.isFinite(floor.y)) continue;
    const start = t - previousTime > .22;
    if (!start) hasLine = true;
    if (index % endTrailStride === 0 && samples[index].sprite) points.push({ index, x, y, floor });
    previousTime = t;
    left = Math.min(left, floor.x);
    right = Math.max(right, floor.x);
    top = Math.min(top, floor.y);
    bottom = Math.max(bottom, floor.y);
  }
  const shortEdge = Math.min(width, height);
  if (!hasLine || points.length < 2 || Math.max(right - left, bottom - top) < shortEdge * .025) return null;

  // Fit the overhead view uniformly and leave room below the line for the wordmark.
  const scale = Math.min(width * .80 / Math.max(1, right - left), height * .68 / Math.max(1, bottom - top));
  const centerX = (left + right) / 2, centerY = (top + bottom) / 2;
  const course = new Map();
  for (const { index, x, y, floor } of points) {
    const center = projection ? projection.toGround(x, y) : { x, y };
    const east = projection ? projection.toGround(x + 1, y) : { x: x + 1, y };
    const south = projection ? projection.toGround(x, y + 1) : { x, y: y + 1 };
    if (!center || !east || !south) continue;
    course.set(index, {
      x: width / 2 + (floor.x - centerX) * scale,
      y: height * .44 + (floor.y - centerY) * scale,
      a: (east.x - center.x) * scale, b: (east.y - center.y) * scale,
      c: (south.x - center.x) * scale, d: (south.y - center.y) * scale,
    });
  }
  return course.size >= 2 ? course : null;
}

async function appendEndCard(canvas, animate = animateFrames) {
  const { width, height } = canvas;
  const samples = driveTrack?.samples ?? [];
  const course = createEndCourse(canvas, samples, groundProjection);
  const trail = createEndTrail(canvas, samples, course);
  const last = document.createElement('canvas');
  last.width = width;
  last.height = height;
  try {
    last.getContext('2d').drawImage(canvas, 0, 0);
    const ctx = canvas.getContext('2d');
    const paper = cardPaperGradient(ctx, width, height);
    const fade = (elapsed, start, duration) => {
      const progress = Math.max(0, Math.min(1, (elapsed - start) / duration));
      return progress * progress * (3 - 2 * progress);
    };
    await animate(3400, 30, elapsed => {
      const revealStart = 320;
      const revealDuration = 1500;
      if (elapsed >= revealStart) {
        trail.paint(Math.min(1, (elapsed - revealStart) / revealDuration), course ? fade(elapsed, 620, 1660) : 0);
      }
      // Let the trail come into focus while the room can still be recognized.
      const paperOpacity = fade(elapsed, 420, 1950);
      if (paperOpacity < 1) ctx.drawImage(last, 0, 0);
      ctx.save();
      ctx.globalAlpha = paperOpacity;
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = fade(elapsed, 120, 1000);
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(trail.canvas, 0, 0);
      ctx.restore();

      if (elapsed > 2400) {
        ctx.save();
        ctx.globalAlpha = fade(elapsed, 2400, 350);
        paintEndTitle(ctx, width, height);
        ctx.restore();
      }
    });
  } finally {
    releaseCanvas(trail.canvas);
    releaseCanvas(last);
  }
}
function appendIntro(canvas, intro, animate = animateFrames) {
  const ctx = canvas.getContext('2d');
  return animate(introDuration, 30, elapsed => {
    intro.paint(elapsed);
    ctx.drawImage(intro.card, 0, 0);
  });
}

function prepareOutputIntro(canvas) {
  const course = driveTrack?.replayCourse;
  const numbers = course && summarizeDrive(course);
  const intro = createIntroCard(canvas, selectedCar, cardWordmark,
    numbers && { course, slides: driveSlides(course), peak: numbers.peak });
  introOverlay = { card: intro.card, start: null, duration: 1000 };
  // The still shown before the video plays is the finished opening, with the whole line drawn.
  intro.paint(introDuration);

  // Show the opening even on devices that defer decoding until playback starts.
  const poster = document.createElement('canvas');
  const scale = Math.min(1, 960 / Math.max(canvas.width, canvas.height));
  poster.width = Math.max(1, Math.round(canvas.width * scale));
  poster.height = Math.max(1, Math.round(canvas.height * scale));
  try {
    poster.getContext('2d').drawImage(intro.card, 0, 0, poster.width, poster.height);
    outputPoster = poster.toDataURL('image/jpeg', .9);
  } catch (error) {
    console.warn('Opening preview image could not be created:', error);
    outputPoster = '';
  } finally {
    releaseCanvas(poster);
  }
  intro.paint(0);
  return intro;
}

async function loadCardWordmark() {
  if (cardWordmark) return;
  const cover = $('studioCover');
  try {
    if (!cover.naturalWidth) await cover.decode?.();
    if (cover.naturalWidth) cardWordmark = createCardWordmark(cover);
  } catch (error) {
    console.warn('The banner wordmark could not be loaded:', error);
  }
}

function scrollToPreview(element, behavior = 'smooth') {
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  element.scrollIntoView({ behavior: reduceMotion ? 'instant' : behavior, block: 'start' });
}

async function holdPreparationPreview() {
  let preview;
  try {
    v.pause();
    if (Math.abs(v.currentTime - selectedCar.time) > .001) await videoSource.seek(selectedCar.time);
    preview = document.createElement('canvas');
    preview.width = Math.min(960, v.videoWidth);
    preview.height = Math.round(v.videoHeight * preview.width / v.videoWidth);
    preview.getContext('2d').drawImage(v, 0, 0, preview.width, preview.height);
    preparationPreview = preview;
    draw();
  } catch (error) {
    releaseCanvas(preview);
    preparationPreview = null;
    console.warn('Could not hold the selected frame for the preview:', error);
  }
}

// The direct effect reuses the same analysis and movie editor as the garage.
// Hold neither a decoder nor an encoder open while the user edits the cuts.
async function makeShiftEffect(file, preview) {
  v.pause();
  const rate = 30;
  const session = await DriftAudio.openFrameExport(file, null, rate);
  if (!session) throw new Error('Source cannot be decoded');
  try {
    outputSourceStart = session.sourceStart;
    const count = Math.max(1, Math.ceil(v.duration * rate - .000001));
    const frames = await getDriveAnalysis(file, session, count, rate);
    driveTrack = createAnalyzedDriveReplay(frames, true);
  } finally {
    await session.close();
  }
  if (!driveTrack.replayCourse || driveTrack.samples.length < 2) {
    throw Object.assign(new Error('No replay course'), {shiftReason:'replayUnavailable'});
  }
  try {
    configureReplay(true);
    showWorkProgress('replayReadingColor');
    const defaults = await driveReplayViewer.prepareShift(selectedCar);
    if (!defaults) throw new Error('3D renderer unavailable');
    const initial = directShiftSettings ?? defaults;
    let settings = {
      smoke: true, ...initial, compare: false, autoScale: defaults.scale,
      scale: initial.scale === initial.autoScale ? defaults.scale : initial.scale,
    };
    if (preview) {
      const url = URL.createObjectURL(file);
      try {
        settings = await $('driveReplay').editShift(url, outputSourceStart, settings);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    if (!settings) {
      setUiText($('progress'), '');
      return;
    }
    preparedMp4 = await makeReplayVideo(settings, true);
    const message = await completeVideoExport(file, 0, outputSourceStart);
    setUiText($('progress'), message);
  } finally {
    driveReplayViewer.setCourse(null);
    forgetReplayVideo();
  }
}

$('analyze').onclick = () => createMovie(false);
$('shiftAdjust').onclick = () => createMovie(true);
async function createMovie(preview) {
  if (!canSelectCar() || selectionGesture || $('analyze').disabled) return;
  const fileInput = $('file');
  const originalFile = activeEdit?.file ?? fileInput.files[0];
  if (!originalFile || !selectedCar) return;

  setUiText($('progress'), '');
  setUiText($('saveStatus'), '');
  resetCameraTimeline();
  resetOutput();
  releaseIntroOverlay();
  driveTrack = null;
  workStage = undefined;
  workspacePhase = 'exporting';
  ready();
  clearPendingVideoFrames();
  let finishedPhase = 'ready';
  try {
    state('');
    showWorkProgress('preparingVideo');
    scrollToPreview($('box'), 'instant');
    await holdPreparationPreview();
    await videoSource.reset();
    workTiming.reset();
    workTiming.notes.video = `${v.videoWidth}x${v.videoHeight} ${v.duration.toFixed(1)}s`;
    let began = performance.now();
    if (cachedBackground?.file !== originalFile) {
      showWorkProgress('preparingBackground', 0, 'prepare', 0, 25);
      cachedBackground = { file: originalFile, frame: await buildBackground() };
    }
    workTiming.add('background', began);
    backgroundFrame = cachedBackground.frame;
    began = performance.now();
    if (selectedCar.time > .05) {
      showWorkProgress('checkingEarlierFrames', 0, 'prepare', 25, 50);
      selectionPath = await backtrackSelection(selectedCar, backgroundFrame);
    }
    workTiming.add('earlier', began);
    if ($('visualMode').value === 'shift') {
      await makeShiftEffect(originalFile, preview);
    } else {
      await loadCardWordmark();
      await analyzeAndExport(originalFile);
    }
    workTiming.show();
    if (preparedMp4) {
      finishedPhase = 'complete';
      rememberFinishedEdit(originalFile);
    }
  } catch (error) {
    console.error(error);
    resetOutput();
    finishedPhase = 'failed';
    state($('visualMode').value === 'shift' ? error.shiftReason ?? 'replayShiftFailed' : 'exportFailed');
    setUiText($('progress'), '');
  } finally {
    $('analysisProgress').hidden = true;
    $('drawingEffect').hidden = true;
    releaseCanvas(preparationPreview);
    preparationPreview = null;
    selectionPath = [];
    releaseAnalysisImages();
    releaseIntroOverlay();
    roi = selectedCar?.box ?? null;
    if (Math.abs(v.currentTime - selectedCar.time) > .001) {
      try {
        await videoSource.seek(selectedCar.time);
        updateSourceTime();
      } catch (error) {
        if (error.name !== 'AbortError') console.warn(error);
      }
    }
    workspacePhase = finishedPhase;
    if (preparedMp4) {
      showOutputPreview();
      copyUiText($('outputPreviewStatus'), $('progress'));
      setUiText($('progress'), '');
      showCompletedVideo();
    } else {
      resetCameraTimeline();
    }
    ready();
    draw();
  }
};
connectLanguageControl($('uiLanguage'));

// Keep the original controls and their handlers as the single source of settings.
// Small side profiles from the actual models, drawn once without a WebGL context.
function drawCarTab(canvas, model) {
  canvas.width = 200;
  canvas.height = 88;
  const ctx = canvas.getContext('2d');
  const colors = ['#dddfe3','#252a32','#374655','#98a5aa','#fff6be','#f14536','#171a20','#a2a8ae'];
  const faces = readLiveryMesh(model);
  const depth = face => face.corners.reduce((z, p) => z + p[2], 0);
  faces.sort((a,b) => depth(a) - depth(b));
  for (const { corners, kind } of faces) {
    ctx.fillStyle = ctx.strokeStyle = colors[kind] ?? colors[0];
    ctx.beginPath();
    for (const [x,y,z] of corners) ctx.lineTo(100 - 186*x, 73 - 186*y + 20*z);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  for (const x of [model.axles.front, model.axles.rear]) {
    for (const [radius,color] of [[1,'#131519'],[.64,'#b1b9bf'],[.38,'#3f4850']]) {
      ctx.beginPath();
      ctx.arc(100 - 186*x, 73 - 186*model.wheelRadius + 20*model.track,
        186*model.wheelRadius*radius, 0, Math.PI*2);
      ctx.fillStyle = color;
      ctx.fill();
    }
  }
}

function mountGarage(){
  const panel=$('driveReplay'), stage=$('replayStage'), summary=panel.querySelector('summary');
  function node(tag,parent,cls,key){
    const el=document.createElement(tag);
    el.className=cls;
    if(key) el.dataset.i18n=key, setUiText(el,key);
    parent.append(el);
    return el;
  }
  function button(parent,cls,key,run){
    const b=node('button',parent,cls,key);
    b.type='button'; b.onclick=run; return b;
  }
  if (new URLSearchParams(location.search).has('fps')) {
    const meter=node('output',stage,'');
    meter.style.cssText='position:absolute;bottom:10px;left:45%;pointer-events:none;color:#fff;background:#111c;padding:5px 9px;border-radius:8px;font:12px monospace';
    const recent=[];
    const log=document.createElement('pre');
    log.style.cssText='font:12px/1.6 monospace;color:#ffe1a3;white-space:pre-wrap';
    panel.reportGap=(ms,mode,time,width)=>{
      if(document.hidden) return;
      recent.unshift(Math.round(ms)+' ms · '+mode+' · '+time.toFixed(1)+'s · '+width+'px');
      recent.length=Math.min(5,recent.length);
    };
    panel.showLog=parent=>{
      log.textContent=recent.length?'100 ms+  /  最近の停止（新しい順）\n'+recent.join('\n'):'100 ms+  /  記録なし';
      parent.append(log);
    };
    panel.reportFrames=(fps,w,h,peak)=>meter.textContent=fps.toFixed(1)+' fps · '+w+'×'+h+' · MAX '+Math.round(peak)+' ms';
  }
  const tray=node('section',stage,'garageTray'), pages={};
  const close=button(tray,'garageClose',null,()=>show(null));
  close.textContent='×';close.setAttribute('aria-label','Close');
  let active;
  function show(name){
    active=name;
    if(name==='map') panel.showLog?.(pages.map);
    if(name==='bench') mark(benchColors,panel.paintId ?? 'auto');
    tray.hidden=!name;
    for(const id in pages) pages[id].hidden=name!==id;
    tray.scrollTop=0;
    if(!name) $('replayCanvas').focus({preventScroll:true});
  }
  for(const id of ['map','bench','save','time']) pages[id]=node('div',tray,'gPage '+id);
  const map=pages.map;
  node('strong',map,'','garageMap');
  const grid=node('div',map,'garageGrid');
  for(const [name,key] of Object.entries({walk:'replayWalk',sofa:'replaySofa',monitor:'replayPlaceMonitor',drone:'replayDrone',ride:'garageRide',tandem:'replayTandemSeat',orbit:'replayOrbit',bench:'garageBench',save:'garageSave'})){
    const b=button(grid,'',key,()=>{show(null);if(pages[name])show(name);else panel.garageAction(name)});
    b.dataset.place=name;
  }
  node('p',map,'','garageHelp');
  map.append($('replayTrackCar'));
  node('strong',pages.bench,'','garageBench');
  pages.bench.append(...panel.querySelectorAll('.driveReplaySize,.replayCarLook'));
  const type=$('replayCarType'), real=$('replayRealColor');
  const paints={
    auto:null, white:[237,237,230], black:[45,49,56], red:[222,38,43],
    orange:[255,123,25], blue:[36,104,225], purple:[138,65,199]
  };
  const palette=id=>Array.isArray(paints[id]) ? [.84,.96,.70,.90,1.08].map(shade=>
    'rgb('+paints[id].map(v=>Math.min(255,Math.round(v*shade))).join(', ')+')') : null;
  function rememberCar(){
    const values={replayCarType:type.value,replayPaintId:panel.paintId,replayRealColor:real.checked};
    return saveReplayChoice(values);
  }
  function choosePaint(id){
    panel.paintId=id;
    driveReplayViewer.setPaint(palette(id));
    driveReplayViewer.setRealColor(id==='original');
  }
  function swatches(parent,select){
    const row=node('div',parent,'garageSwatches');
    for(const [name,rgb] of Object.entries(paints)){
      const b=button(row,'',null,()=>select(name));
      b.dataset.paint=name;
      b.style.setProperty('--body-color',rgb?'rgb('+rgb.join(',')+')':'conic-gradient(#ffb542,#e54652,#8567df,#4cbada,#49ca96,#ffb542)');
      bindUiText(b,()=>{b.title=uiText('paint_'+name);b.setAttribute('aria-label',b.title)});
    }
    return row;
  }
  function mark(row,id){
    for(const b of row.children) b.setAttribute('aria-pressed',String(b.dataset.paint===id));
  }
  const benchColors=swatches(pages.bench,id=>{
    choosePaint(id);
    mark(benchColors,id);
    rememberCar();
  });
  pages.bench.querySelector('.replayCarLook').after(benchColors);
  panel.rememberCar=rememberCar;
  panel.restorePaint=id=>{
    panel.paintId=Object.hasOwn(paints,id)||id==='original'?id:null;
    driveReplayViewer.setPaint(palette(panel.paintId));
  };

  const setup=node('section',stage,'garageSetup');
  setup.hidden=true;
  setup.setAttribute('role','dialog');
  setup.setAttribute('aria-modal','true');
  setup.setAttribute('aria-labelledby','garageChooseTitle');
  const display=node('div',setup,'carDisplay');
  button(display,'setupExit','garageExit',()=>panel.exitGarage());
  const preview=node('canvas',display,'carPreview');
  preview.width=760;preview.height=420;
  const form=node('div',setup,'carForm');
  node('small',form,'').textContent='DRIFT ECHO   /   GARAGE';
  node('h2',form,'','garageChoose').id='garageChooseTitle';
  const model=type.cloneNode(true);
  model.id='garageModel';
  model.disabled=false;
  bindUiText(model,()=>model.setAttribute('aria-label',uiText('replayCarType')));
  form.append(model);
  const pager=node('div',display,'carPager');
  pager.setAttribute('aria-hidden','true');
  const dots=Array.from(model.options,()=>node('span',pager,''));
  // Native fullscreen can suppress the CSS rotation even on an upright phone.
  const rotatedDisplay=()=>getComputedStyle(stage).transform!=='none';
  let swipe;
  display.onpointerdown=e=>{
    if(model.disabled || e.button!==0 || e.target.closest('button')) return;
    if(!e.isPrimary){swipe=null;return}
    swipe={id:e.pointerId,x:e.clientX,y:e.clientY,turned:rotatedDisplay()};
    display.setPointerCapture(e.pointerId);
  };
  display.onpointercancel=display.onlostpointercapture=e=>{
    if(swipe?.id===e.pointerId) swipe=null;
  };
  display.onpointerup=e=>{
    if(swipe?.id!==e.pointerId) return;
    const {x,y,turned}=swipe;
    swipe=null;
    if(setup.hidden || turned!==rotatedDisplay()) return;
    const dx=turned?e.clientY-y:e.clientX-x;
    const dy=turned?x-e.clientX:e.clientY-y;
    if(Math.abs(dx)<32 || Math.abs(dx)<1.35*Math.abs(dy)) return;
    const count=model.options.length;
    model.selectedIndex=(model.selectedIndex+(dx<0?1:-1)+count)%count;
    refreshCar();
  };
  const colorName=node('div',form,'paintName');
  let draft, prior;
  const colors=swatches(form,id=>{draft=id;refreshCar()});
  const cutout=button(form,'useCutout','replayRealColor',()=>{
    draft=draft==='original'?'auto':'original';
    refreshCar();
  });
  const notice=node('div',display,'cutoutNotice');
  notice.setAttribute('role','status');
  panel.liveryState=state=>{
    if(setup.hidden || draft!=='original') return;
    start.disabled=state!=='ready';
    notice.hidden=state==='ready';
    setUiText(notice,state==='loading'?'replayReadingColor':state==='failed'?'replayNoColor':'');
    driveReplayViewer.previewCar(preview,null);
  };
  function refreshCar(){
    dots.forEach((dot,index)=>dot.classList.toggle('current',index===model.selectedIndex));
    const original=draft==='original';
    start.disabled=original;
    notice.hidden=true;
    cutout.setAttribute('aria-pressed',String(original));
    if(!original && real.checked) driveReplayViewer.setRealColor(false);
    driveReplayViewer.setCarType(model.value);
    mark(colors,draft);
    setUiText(colorName,'paint_'+draft);
    if(original) driveReplayViewer.setRealColor(true);
    else driveReplayViewer.previewCar(preview,palette(draft));
  }
  model.onchange=refreshCar;
  const start=button(form,'startDrive','garageStart',()=>{
    if(setup.hidden) return;
    choosePaint(draft);
    rememberCar();
    closeSetup();
    startDrive();
  });
  function closeSetup(){
    swipe=null;
    panel.choosingCar=false;
    setup.hidden=true;
    for(const child of stage.children) if(child!==setup) child.inert=false;
    stage.classList.remove('choosingCar');
    prior=null;
  }
  function cancelSetup(){
    if(!prior) return;
    draft='auto';
    driveReplayViewer.setRealColor(false);
    driveReplayViewer.setCarType(prior);
    closeSetup();
  }
  function pickCar(){
    replayClock.pause();
    pager.hidden=model.disabled=type.disabled;
    cutout.hidden=real.disabled;
    tip.hidden=true;
    prior=model.value=type.value;
    draft='auto';
    panel.choosingCar=true;
    setup.hidden=false;
    stage.classList.add('choosingCar');
    for(const child of stage.children) if(child!==setup) child.inert=true;
    refreshCar();
    model.focus({preventScroll:true});
  }
  panel.changeOriginal=enabled=>{
    choosePaint(enabled?'original':'auto');
    mark(benchColors,panel.paintId);
    return rememberCar();
  };
  node('strong',pages.save,'','garageSave');
  pages.save.append(panel.querySelector('.replaySaving'),$('replaySaveStatus'));
  // The radio group and the garage share a single model choice.
  const cars = $('shiftCars');
  panel.syncCarTabs = () => {
    if ($('visualMode').value !== 'shift') return;
    if (!cars.childElementCount) {
      for (const option of type.options) {
        const label = node('label', cars, '');
        const input = node('input', label, '');
        input.type = 'radio';
        input.name = 'shiftCar';
        input.value = option.value;
        input.onchange = () => {
          if (!input.checked || isExporting()) return;
          driveReplayViewer.setCarType(input.value);
          if (directShiftSettings) directShiftSettings.scale = directShiftSettings.autoScale;
        };
        const icon = node('canvas', label, '');
        icon.setAttribute('aria-hidden', 'true');
        drawCarTab(icon, replayCarTypes[option.value]);
        node('span', label, '', 'carTab_' + option.value);
      }
    }
    for (const input of cars.elements) input.checked = input.value === type.value;
  };

  const inline = $('shiftInline');
  let finishDirect;
  const directEditor = createShiftEditor({
    stage: inline, node, button, viewer: driveReplayViewer, sizeInput: $('replayCarSize'),
    close(_, settings, restore) {
      directShiftSettings = settings;
      inline.hidden = true;
      if (restore) finishDirect(null);
    },
    exportMovie(settings) { finishDirect(settings); },
  });
  panel.editShift = (url, start, settings) => new Promise((resolve, reject) => {
    finishDirect = resolve;
    inline.hidden = false;
    try {
      directEditor.open(url, start, false, settings);
      scrollToPreview(inline, 'instant');
    } catch (error) {
      inline.hidden = true;
      reject(error);
    }
  });
  const editor = createShiftEditor({
    stage, node, button, viewer: driveReplayViewer, sizeInput: $('replayCarSize'),
    close(resume) {
      if (!panel.open) return;
      show('save');
      $('replayShift').focus({ preventScroll:true });
      if (resume) replayClock.play().catch(() => {});
    },
    exportMovie: settings => makeReplayVideo(settings),
  });
  $('replayShift').onclick = () => {
    const playing = !replayClock.paused;
    replayClock.pause();
    show(null);
    editor.open(replayClockUrl, outputSourceStart, playing);
  };
  panel.dismissShift = editor.dismiss;
  node('strong',pages.time,'','garageTime');
  pages.time.append(panel.querySelector('.driveReplayTransport'));
  for(const rate of [.25,.5,1,2]){
    const b=button(pages.time,'',null,()=>{replayClock.playbackRate=rate;updateRate()});
    b.textContent=rate+'×';b.dataset.rate=rate;
  }
  function updateRate(){for(const b of pages.time.querySelectorAll('[data-rate]')) b.setAttribute('aria-pressed',Number(b.dataset.rate)===replayClock.playbackRate)}
  updateRate();
  const back=button(stage,'gFloat gBack','garageExit',()=>active?show(null):panel.garageAction('back'));
  button(stage,'gFloat gMap','garageMap',()=>show('map'));
  button(stage,'gFloat gTime','garageTime',()=>show('time'));
  const focusCar=button(stage,'gFloat gFocusCar','garageFocusCar',()=>{
    panel.garageAction('focusCar');
    $('replayCanvas').focus({preventScroll:true});
  });
  focusCar.hidden=true;
  panel.showCarReturn=visible=>{focusCar.hidden=!visible};
  const seat=button(stage,'gFloat gSeat','garageSeat',()=>panel.garageAction('next'));
  const tip=node('div',stage,'gTip','garageHelp');
  panel.openBench=()=>show('bench');
  panel.updateGarage=(view,spot)=>{
    seat.hidden=view!=='onboard';
    if(view==='onboard') tip.hidden=true;
    setUiText(back,view==='onboard'?'replayGetOut':view==='watch'&&spot==='walk'?'garageExit':'replayStepBack');
    stage.dataset.mode=view==='watch'?spot:view;
  };
  panel.exitGarage=()=>{cancelSetup();garageScreen.leave();panel.open=false;replayClock.pause()};
  let timer;
  function enter(){
    outputVideo.pause();
    panel.entering=true;
    panel.open=true;panel.ontoggle();
    if($('replayCanvas').hidden) {panel.entering=false;return;}
    show(null);
    updateRate();
    garageScreen.enter();
    panel.entering=false;
    if(!panel.paintId) return pickCar();
    startDrive();
  }
  function startDrive(){
    panel.garageAction('walk');
    $('replayCanvas').focus({preventScroll:true});
    tip.hidden=false;clearTimeout(timer);timer=setTimeout(()=>tip.hidden=true,4600);
    if(replayClock.paused) $('replayPlay').click();
  }
  summary.onclick=e=>{e.preventDefault();if(panel.open)panel.exitGarage();else enter()};
  new MutationObserver(()=>{if(panel.open&&!garageScreen.open)panel.open=false}).observe(stage,{attributes:true,attributeFilter:['class']});
  stage.addEventListener('pointerdown',e=>{tip.hidden=true;if(active&&!tray.contains(e.target)){show(null);e.stopPropagation()}},true);
  panel.addEventListener('toggle',()=>{if(!panel.open){editor.dismiss();cancelSetup();if(garageScreen.open)garageScreen.leave()}});
}
if(typeof MutationObserver==="function") mountGarage();
})();
