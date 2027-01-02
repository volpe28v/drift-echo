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
const historyAnalysisVersion = 5;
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
// The video, car and tilt whose drive the garage is ready to show.
let replayReady = null;
const driveReplayViewer = createDriveReplayViewer({
  panel: $('driveReplay'), canvas: $('replayCanvas'), onboard: $('replayOnboard'), drone: $('replayDrone'),
  watchButton: $('replayWatch'), spots: $('replaySpots'), broadcastSpot: $('replayBroadcast'), sofaSpot: $('replaySofa'), walkSpot: $('replayWalk'),
  trackCar: $('replayTrackCar'),
  orbitButton: $('replayOrbit'), orbitHelp: $('replayOrbitHelp'),
  seats: $('replaySeats'), driverSeat: $('replayDriverSeat'), eyesSeat: $('replayEyesSeat'), roadSeat: $('replayRoadSeat'), wheelSeat: $('replayWheelSeat'), rearSeat: $('replayRearSeat'), tandemSeat: $('replayTandemSeat'),
  original: $('replayBeforeRotation'), corrected: $('replayAfterRotation'), rotationComparison: $('replayRotationComparison'),
  play: $('replayPlay'), seek: $('replaySeek'), timeLabel: $('replayTime'), status: $('replayStatus'),
  carSize: $('replayCarSize'), carSizeValue: $('replayCarSizeValue'),
  carType: $('replayCarType'), carKit: $('replayCarKit'), carWing: $('replayCarWing'), realColor: $('replayRealColor'), realColorStatus: $('replayRealColorStatus'),
  carLights: $('replayCarLights'), carPods: $('replayCarPods'), chaseCar: $('replayChaseCar'), rallySmoke: $('replayRallySmoke'), getOut: $('replayGetOut'), backdropChoice: $('replayBackdrop'), floorChoice: $('replayFloor'),
  video: replayClock, driveStart: () => outputSourceStart,
});
// Only one of the two plays at a time: the finished video, or the 3D replay with the sound of the original.
replayClock.onloadedmetadata = replayClock.ontimeupdate = replayClock.onseeking = replayClock.onseeked =
  replayClock.onended = replayClock.onpause = () => driveReplayViewer.sync();
replayClock.onplay = () => {
  outputVideo.pause();
  driveReplayViewer.sync();
};
// An engine over the sound of the drive, where one is asked for in the pit.
const engineVoice = createEngineVoice({ clock: replayClock, tell: word => setUiText($('replayEngineStatus'), word ?? '') });
// Drives kept on this device. `keptDrive` is the one the garage shows without its video, with what to put back once
// it is left; `keptCards` are their photos for the wall, the newest first.
const driveCollection = createDriveCollection(window);
const keptCourses = new WeakMap();
let keptDrive = null, keptCards = [], keptSwitching = false;
// While they are played as a medley: what it was started from, to go back to.
let medleyFrom = null;
// The drives whose photo was taken down while their video was still open: they are not kept again by themselves.
const droppedCourses = new WeakSet();
const garageScreen = createReplayFullscreen({ stage: $('replayStage'), button: $('replayFull'), viewer: driveReplayViewer });
// The drive in numbers, over the finished video: the same screen as in the garage, without a seat to look out of.
// The finished video is its clock, so its sound goes on while the numbers are read.
function analysisNode(tag, parent, name, key) {
  const element = document.createElement(tag);
  element.className = name;
  if (key) {
    element.dataset.i18n = key;
    setUiText(element, key);
  }
  parent.append(element);
  return element;
}
let outputSeat = null;
function dropOutputSeat() {
  outputSeat?.dispose();
  outputSeat = null;
}
const outputAnalysis = createAnalysisScreen({
  stage: $('outputAnalysis'),
  node: analysisNode,
  button: (parent, name, key, run) => Object.assign(analysisNode('button', parent, name, key), { type: 'button', onclick: run }),
  viewer: {
    get course() { return driveTrack?.replayCourse ?? null; },
    // The view from the car, made when it is first asked for and kept for as long as the video is.
    drawSeatTo(target, time) {
      const course = driveTrack?.replayCourse;
      if (outputSeat && outputSeat.course !== course) dropOutputSeat();
      // The background of the frames is let go of once the video is made; the one kept for the file is still there.
      outputSeat ??= createReplaySeat(course, backgroundFrame ?? cachedBackground?.frame, {
        carScale: driveReplayViewer.carScaleFor(course), smoke: replaySmokeSettings(),
      });
      outputSeat?.draw(target, time);
      return Boolean(outputSeat);
    },
  },
  clock: outputVideo,
  source: () => ({ url: outputUrl, start: outputDriveStart }),
  turned: () => false,
  closed: () => $('analyzeOutput').focus({ preventScroll: true }),
});
$('analyzeOutput').onclick = () => outputAnalysis.show();

const garage = createGarageScreen({
  find: $, viewer: driveReplayViewer, filmedCar: model => glimpseFilmedCar(model), clock: replayClock, fullscreen: garageScreen,
  save: choice => saveReplayChoice(choice), makeMovie: (settings, progress) => makeReplayVideo(settings, null, progress), isExporting: () => isExporting(),
  source: () => ({ url: replayClockUrl, start: outputSourceStart, filmed: !keptDrive, engine: () => engineVoice.url }), pauseOutput: () => outputVideo.pause(),
  prepare: () => prepareGarage(),
  album: {
    available: driveCollection.available,
    cards: () => keptCards,
    shown: () => {
      const id = keptDrive?.id ?? keptCourses.get(driveReplayViewer.course);
      return keptCards.some(card => card.id === id) ? id : null;
    },
    // Only a drive read from a video in the page can be kept: a kept one already is.
    keepable: () => !keptDrive && Boolean(driveReplayViewer.course) && driveReplayViewer.course === driveTrack?.replayCourse,
    keep: () => keepShownDrive(),
    open: id => openKeptDrive(id),
    remove: id => removeKeptDrive(id),
    tour: {
      free: () => !keptSwitching && !isExporting() && !replayMaking,
      open: inGarage => openMedley(inGarage),
      show: (id, still) => showKeptDrive(id, still),
      close: () => closeMedley(),
    },
  },
  left: () => {
    // While the car still stands there as it was left.
    renewDrivePhoto();
    leaveKeptDrive();
  },
});
const replayFilename = 'drift-echo-3d.mp4';
let replayVideo = null, replayVideoSource = null, replayMaking = false, outputSourceStart = 0;

function forgetReplayVideo() {
  replayVideo = replayVideoSource = null;
  $('replaySave').hidden = true;
  replayMaking = false;
  setUiText($('replaySaveStatus'), '');
}

// What went wrong as a movie was made, in few words: how far it was, what was thrown, and whether 3D can still be drawn.
// A phone shows no console, so it is told on the page.
function movieFailure(error) {
  let drawing = 'none';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (gl) drawing = gl.isContextLost() ? 'lost' : 'ok';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch (failed) {
    drawing = failed?.name ?? 'none';
  }
  return [error?.movieStep, `${error?.name ?? 'Error'}: ${error?.message ?? error}`.slice(0, 320), `WebGL ${drawing}`].filter(Boolean).join(' / ');
}

// An encoder that could not be had is no fault of the footage, and may be there on another try.
const movieFailureText = error => error?.movieStep === 'encoder' ? 'replayEncoderBusy' : 'replayShiftFailedAt';

// The drive as a video of its own, from its start to its end with the video's sound: the cameras, the car and the
// surroundings that `shift` asks for.
// `progress` is told of each frame of the drive as it is made: the picture, its time, and the part that is done.
async function makeReplayVideo(shift, previewCanvas = null, progress = null) {
  const status = $('replaySaveStatus');
  // A kept drive has no video: it stands for itself here, and its sound is the file that was kept with it.
  const kept = keptDrive, original = kept ?? activeEdit?.file ?? $('file').files[0];
  const rate = 30, length = driveReplayViewer.duration;
  if (replayMaking || !original || !length) return;
  forgetReplayVideo();
  replayVideoSource = original;
  replayMaking = true;
  outputVideo.pause();
  replayClock.pause();
  const canvas = document.createElement('canvas');
  // A movie that shows the footage is read from it frame by frame and has its shape.
  const filmed = !kept && shift.footage !== false;
  const ratio = filmed && v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9;
  const longEdge = Math.max(ratio, 1/ratio);
  const shortSide = Math.min(720, 2 * Math.round(640 / longEdge));
  const longSide = Math.min(1280, 2 * Math.round(shortSide * longEdge / 2));
  canvas.width = ratio >= 1 ? longSide : shortSide;
  canvas.height = ratio >= 1 ? shortSide : longSide;
  // While it is made, the page shows the drive alone. The cards belong to the finished video.
  if (previewCanvas) Object.assign(previewCanvas, { width: canvas.width, height: canvas.height });
  const shown = previewCanvas?.getContext('2d');
  let session, iterator, source, intro, step = 'encoder';
  try {
    await loadCardWordmark();
    await garage.readyPaints();
    session = filmed ? await DriftAudio.openFrameExport(original, canvas, rate, 8000000)
      : await DriftAudio.openCanvasExport(canvas, rate);
    if (!session) throw new Error(`No encoder or unreadable source: ${await DriftAudio.describeEncoders({ width: canvas.width, height: canvas.height, bitrate: 8000000, rate })}`);
    const ctx = canvas.getContext('2d'), frames = Math.max(1, Math.ceil(length * rate - .000001));
    // The 3D video opens and closes with the same cards as every other video.
    let written = 0;
    const animate = async (duration, _fps, paint) => {
      const count = Math.ceil(duration * rate / 1000);
      for (let i = 0; i < count; i++) {
        paint(i === count - 1 && i > 0 ? duration : i * 1000 / rate);
        await session.addFrame(written++);
      }
    };
    step = 'intro';
    intro = createOutputIntro(canvas);
    if (previewCanvas) keepOutputPoster(intro, canvas);
    await appendIntro(canvas, intro, animate);
    const driveStart = written / rate;
    if (filmed) iterator = session.frames(frames);
    let shownPercent = -1;
    for (let index = 0; index < frames; index++) {
      step = `frame ${index}/${frames}`;
      if (iterator) {
        const { value, done } = await iterator.next();
        source = value?.canvas ?? source;
        if (done || !source) throw new Error('Missing source frame');
      }
      const drawn = replayVideoSource === original && driveReplayViewer.drawShiftTo(ctx, index / rate, source ?? null, shift);
      if (!drawn) throw new Error('The replay was closed');
      if (shown) {
        shown.drawImage(canvas, 0, 0);
        previewCanvas.hidden = false;
      }
      // The opening card lifts off the first second of the drive.
      const lifted = index / rate / introFade;
      if (lifted < 1) {
        ctx.save();
        ctx.globalAlpha = 1 - lifted;
        ctx.drawImage(intro.card, 0, 0);
        ctx.restore();
      }
      progress?.({ picture: canvas, time: index / rate, done: index / frames });
      await session.addFrame(written++);
      const percent = Math.floor(index / frames * 100);
      if (percent !== shownPercent) {
        shownPercent = percent;
        if (previewCanvas) {
          showWorkProgress('drawingEffects', percent, 'draw', 0, 100, index / rate);
        } else setUiText(status, 'replayMaking', percent);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    // The cutouts of a filmed video lie where the camera saw them, so a 3D video closes on the line of its opening.
    progress?.({ time: length, done: 1 });
    step = 'ending';
    await appendEndCard(canvas, animate, createEndLine(canvas));
    let video = await session.finish(), message = 'replayMade';
    if (previewCanvas) return { video, driveStart };
    try {
      let heard = kept ? kept.sound : original;
      if (engineVoice.on) try {
        // A movie that leaves the filmed floor for a track of earth is heard on asphalt before it and after it.
        const course = driveReplayViewer.course, earth = shift.place && filmed && course && engineVoice.ground === 'gravel';
        const engine = await (earth ? engineVoice.turning({ before: 'asphalt', come: seconds => readPlaceShare(course, seconds, outputSourceStart) }) : engineVoice.ready());
        if (engine) heard = await DriftAudio.encodeSound(engine.blob);
      } catch (error) {
        console.warn('The engine sound could not be added to the 3D video:', error);
        message = 'replayMadeNoEngine';
      }
      if (heard) video = await DriftAudio.addOriginalAudio(
        video, heard, driveStart, length, filmed ? session.sourceStart : outputSourceStart) ?? video;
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
    if (error instanceof Object) error.movieStep = step;
    if (previewCanvas) throw error;
    console.warn('The 3D video could not be made:', error);
    setUiText(status, movieFailureText(error), movieFailure(error));
  } finally {
    await iterator?.return().catch(() => {});
    await session?.close().catch(() => {});
    if (source) releaseCanvas(source);
    releaseCanvas(intro?.card);
    releaseCanvas(canvas);
    if (replayVideoSource === original) replayMaking = false;
  }
}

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
let outputUrl = null;
let outputPoster = '';
let sharingOutputUrl = null;
let outputDriveStart = 0;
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
// The tilt that the car's own size points to, from the last reading of a drive: `ends` tell how the car lay spread in
// the picture, frame by frame, and `found` is the tilt, or null where there was too little to go by.
let carTilt = null;
// Which way the floor falls away in the picture, in degrees clockwise from straight up. Zero without a tilt.
let groundDirection = 0;
const tiltPad = createTiltPad($('groundPad'), (degrees, direction) => {
  setGroundAngle(degrees, false, direction);
  refreshSelectedCarRectangle();
  draw();
});
// What an analysis is kept under: the angle alone while the floor falls straight away, as it was before it could be turned.
function groundTiltKey(angle = Number($('groundAngle').value) || 0, direction = groundDirection) {
  return angle && direction ? `${angle}@${direction}` : angle;
}
let groundAngleEstimated = false;
let driveTrack = null;
let cameraSchedule = null;
let frameExportInProgress = false;
let preparationPreview = null;
let workStage;
let workProgressPosition = 0;
const smokeTextures = new Map();

// The chosen car has two ways to go, and a switch shows one of them at a time.
let pathChoice = 'movie';
function showPath() {
  // A kept drive is only ever seen in the garage: there is nothing to choose where no car is chosen in a video.
  const open = !$('driveReplay').hidden, both = open && !$('analyze').hidden;
  const garagePath = open && (keptDrive ? true : both && pathChoice === 'garage');
  $('pathSwitch').hidden = !both || Boolean(keptDrive);
  $('editorActions').classList.toggle('garagePath', garagePath);
  $('pathMovieTab').setAttribute?.('aria-selected', String(!garagePath));
  $('pathGarageTab').setAttribute?.('aria-selected', String(garagePath));
}
$('pathMovieTab').onclick = () => { pathChoice = 'movie'; showPath(); };
$('pathGarageTab').onclick = () => { pathChoice = 'garage'; showPath(); };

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
  if (!preview || crop) {
    ctx.drawImage(source, 0, 0);
    driveTrack?.rubber?.paint(ctx, time, source);
  }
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

function smokeTexture({ kind, texture }) {
  let textures = smokeTextures.get(kind);
  if (!textures) {
    textures = Array.from({ length: smokeVariants }, (_, variant) => makeSmokeTexture(variant, kind));
    smokeTextures.set(kind, textures);
  }
  return textures[texture];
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
    const spread = puff.size + puff.growth * (1 - (1 - progress) ** 2);
    const lift = puff.lift ?? 0;
    const loft = lift ? 1 - Math.exp(-age / (haze || puff.kind === 'white' ? .55 : .20)) : 0;
    const height = spread * (haze ? .48 + .20 * loft : .75);
    const x = puff.x + puff.vx * age;
    const y = puff.y + puff.vy * age - lift * loft;
    ctx.globalAlpha = alpha;
    ctx.drawImage(smokeTexture(puff), x - spread / 2, y - height / 2, spread, height);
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

function drawRecordedPreview(canvas, crop) {
  o.save();
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.clearRect(0, 0, ov.width, ov.height);
  o.drawImage(canvas, 0, 0, ov.width, ov.height);
  o.restore();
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
  if (frameExportInProgress || (isExporting() && $('visualMode').value === 'shift')) return;
  o.clearRect(0, 0, ov.width, ov.height);
  if (isExporting()) {
    const time = typeof mediaTime === 'number' ? mediaTime : v.currentTime;
    const crop = zoomCropAt(time);
    paintDriveFrame(o, time, { opacity, preview: true, crop });
    return;
  }

  // The floor under a moving camera is leveled as the video is read, not by this guide.
  if (!$('movingCamera').checked && (groundGuide.length || groundMarker)) {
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

// While the 3D effect is chosen, the car's outline is drawn at the size its slider asks for, about where the car
// stands, so that the size is set by eye against the filmed car.
function resizeForShift(rectangle) {
  const share = $('visualMode').value === 'shift' ? Number($('shiftSize').value) / 100 : 1;
  if (share === 1) return;
  const floor = rectangle.corners ?? rectangle.frame?.slice(0, 4);
  if (!floor) {
    rectangle.length *= share;
    rectangle.breadth *= share;
    return;
  }
  const x = floor.reduce((sum, corner) => sum + corner.x, 0) / floor.length;
  const y = floor.reduce((sum, corner) => sum + corner.y, 0) / floor.length;
  const resized = corner => ({ x: x + (corner.x - x) * share, y: y + (corner.y - y) * share });
  if (rectangle.corners) rectangle.corners = rectangle.corners.map(resized);
  if (rectangle.frame) rectangle.frame = rectangle.frame.map(resized);
}

// While the 3D effect is chosen, its car is laid over the chosen frame at the size its slider asks for.
let shiftCarPicture = null;
function paintShiftCar() {
  if ($('visualMode').value !== 'shift' || !selectedCar) return false;
  shiftCarPicture ??= document.createElement('canvas');
  if (shiftCarPicture.width !== ov.width || shiftCarPicture.height !== ov.height) {
    Object.assign(shiftCarPicture, { width: ov.width, height: ov.height });
  }
  let drawn = false;
  try {
    drawn = driveReplayViewer.previewShiftCar(shiftCarPicture, selectedCar, groundProjection, v.videoWidth, v.videoHeight,
      Number($('shiftSize').value) / 100);
  } catch (error) {
    console.warn('Could not draw the 3D car over the frame:', error);
  }
  if (!drawn) return false;
  o.save();
  o.globalAlpha = .62;
  o.drawImage(shiftCarPicture, 0, 0, ov.width / devicePixelRatio, ov.height / devicePixelRatio);
  o.restore();
  return true;
}

function paintSelectionBox(box) {
  if (box === selectedCar?.box) {
    const corrected = selectedCar.groundRectangle;
    const raw = selectedCar.detectedRectangle;
    const rectangle = corrected ? { corners: corrected.corners, frame: corrected.frame, orientationCandidate: corrected.usable }
      : raw && { ...raw, orientationCandidate: !groundProjection &&
        raw.apparentLength !== undefined };
    if (rectangle) {
      // The outline stays as it was read, with the 3D car over it. Without a 3D car the outline shows the size.
      if (!paintShiftCar()) resizeForShift(rectangle);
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
  workspacePhase = 'loading';
  showingOutput = false;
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
  showCameraMoves(false);
  cameraAsked = false;
  movingRead = null;
  tiltMissed = tiltByHand = false;
  groundDirection = 0;
  $('groundAngle').value = '0';
  showGroundAngle(0);
  selectionGesture = roi = null;
  pendingCarSelection = selectionPointerRelease = null;
  resetOutput();
  driveReplayViewer.setCarSize(null);
  garage.restorePaint(null);
  driveReplayViewer.setCarType('sedan');
  driveReplayViewer.setCarKit('aero');
  driveReplayViewer.setCarWing('own');
  driveReplayViewer.setRealColor(false);
  driveReplayViewer.setBackdrop('loft');
  driveReplayViewer.setFloor('video');
  chooseTires($('replayTires').checked);
  showPitMat('echo');
  ready();
  setUiText($('saveStatus'), '');
  setUiText($('progress'), '');
  $('empty').classList.remove('hidden');
  v.classList.add('hidden');
  state('loadingVideo');
  const loading = videoSource.open(file);
  const signal = videoSource.signal;
  try {
    await loading;
    if (signal?.aborted || activeEdit !== edit) return;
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
      state('movingChecking');
      const moves = await readCameraMoves(signal);
      if (signal?.aborted || activeEdit !== edit) return;
      workspacePhase = 'ready';
      if (moves) showCameraMoves(true);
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
  if (!selectedCar) state($('movingCamera').checked ? 'tapMovingCar' : 'tapCar');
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
  $('editorActions').hidden = !keptDrive && !medleyFrom && (workspacePhase === 'empty' || workspacePhase === 'loading' || choosingHistory);
  $('keptGarage').hidden = !keptCards.length;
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
  $('movingCameraOption').hidden = $('sourceSeek').hidden;
  $('movingCamera').disabled = !selectable;
  $('sourceTime').disabled = !canSelectCar();
  $('box').classList.toggle('calibrate', canSelectCar());
  $('groundAngle').disabled = !selectable;
  tiltPad.enable(selectable);
  $('file').disabled = isExporting();
  $('analyze').disabled = !selectable || !selectedCar;
  $('analyze').hidden = !canSelectCar() || !selectedCar;
  // The garage is entered from the car that was chosen, as the other thing to do with it.
  $('driveReplay').hidden = $('analyze').hidden && !keptDrive && !medleyFrom;
  showPath();
  // The effect belongs to the video that is made of the car, so it waits for the car as the button does.
  $('effectOptions').hidden = $('effectDetails').hidden = !selectedCar;
  $('shiftTab').disabled = $('shiftCars').disabled = $('shiftKits').disabled = $('shiftPaints').disabled = $('shiftSize').disabled = $('shiftCamera').disabled = isExporting();
  garage.syncCarTabs();
  setUiText($('analyzeLabel'), $('visualMode').value === 'shift' ? 'shiftMake' : outputUrl ? 'remake' : 'create');
  $('uiLanguage').disabled = isExporting();
  if (!isExporting()) $('onboardCuts').disabled = $('onboardWipe').disabled = false;
  // The slider and the pad are for the tilt that could not be found: they are put away until that happens, or until
  // they are asked for. A tilt that was set by hand keeps them out.
  const reading = Boolean(tiltReading), setByHand = groundAngleSet && !groundAngleEstimated;
  const byHand = !reading && (tiltByHand || setByHand || (Boolean(selectedCar) && tiltMissed));
  $('groundAngle').hidden = $('groundPad').hidden = !byHand;
  $('groundAngleManual').hidden = byHand || reading;
  $('groundAngleManual').disabled = !selectable;
  $('groundAngleManual').ariaExpanded = String(byHand);
  $('groundAngleProgress').hidden = !reading;
  const missed = byHand && tiltMissed && !setByHand;
  setUiText($('groundAnglePrompt'), reading ? 'tiltReading' : missed ? 'tiltMissed' : 'tiltHint');
  $('groundAnglePrompt').classList.toggle('busy', reading);
  $('groundAnglePrompt').hidden = !reading && !missed && (!byHand || $('analyze').disabled || groundAngleSet);
  showCarTiltAdvice();
  $('adjustOutput').hidden = !outputUrl;
  $('webm').disabled = !outputUrl || isExporting() || sharingOutputUrl === outputUrl;
  $('png').disabled = $('csv').disabled = !selectable || !driveTrack?.samples.length;
}

function showGroundAngle(angle, estimated = false) {
  groundAngleEstimated = estimated;
  bindUiText($('groundAngleValue'), () => {
    const turned = groundDirection ? `${angle}° ${tiltDirectionText(groundDirection)}` : `${angle}°`;
    $('groundAngleValue').textContent = !estimated ? turned : groundDirection ? uiText('autoTilt', turned) : uiText('autoDegrees', angle);
  });
  showCarTiltAdvice();
  tiltPad.show(angle, groundDirection);
  bindUiText($('groundAngle'), () => {
    const degrees = angle ? uiText('degreeText', angle) : uiText('noTilt');
    $('groundAngle').setAttribute('aria-valuetext', estimated ? uiText('autoTiltText', degrees) : degrees);
  });
}

// An estimate only knows a floor that falls straight away. The slider keeps the direction the pad gave.
function setGroundAngle(angle, estimated = false, direction = estimated ? 0 : groundDirection) {
  groundDirection = angle > 0 ? direction : 0;
  if (cachedDriveAnalysis?.tilt !== groundTiltKey(angle)) cachedDriveAnalysis = null;
  groundAngleSet = true;
  $('groundAnglePrompt').hidden = true;
  $('groundAngle').value = String(angle);
  const guide = angle > 0 ? groundGuideForTilt(v.videoWidth, v.videoHeight, angle, groundDirection) : null;
  groundGuide = guide?.corners ?? [];
  groundProjection = guide ? createGroundProjection(guide.corners, guide.ratio, guide.eye) : null;
  showGroundAngle(angle, estimated);
}

// The tilt as the floor shows it, looked for once a car is chosen: a video that was only opened is not read yet.
function estimateFloorTilt(frame) {
  if (groundAngleSet) return;
  try {
    frame ??= grabSelectionFrame();
    applyEstimatedGroundAngle(frame);
    // Ahead of a marker too far off to measure well: a few pixels of green were once taken for a circle at 69 degrees.
    if (!groundAngleSet) {
      const wide = grabSelectionFrame(960);
      applyGroundEstimate(estimateLineTilt(wide));
      if (!groundAngleSet) applyEstimatedGroundAngle(wide, undefined, true);
    }
    if (!groundAngleSet) applyGroundEstimate(estimateTileTilt(frame));
  } catch (error) {
    console.warn('Could not estimate the tilt of the floor:', error);
  }
}

function applyEstimatedGroundAngle(frame, carBox, distantMarkers = false) {
  if (!frame || groundAngleSet) return;
  applyGroundEstimate(estimateGroundTilt(frame, carBox, distantMarkers));
}

function applyGroundEstimate(estimate) {
  if (!estimate) return;
  groundMarker = estimate.marker;
  // A flattened circle is measured too steep, and a shallower correction reduces distortion of the detected car
  // rectangle. The lines of a floor give its tilt as it is, with the way it falls.
  if (estimate.exact) setGroundAngle(estimate.angle, true, estimate.direction);
  else setGroundAngle(Math.max(0, estimate.angle - 10), true);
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
  // It is compared with the frames of the video pixel by pixel, so it has to be of the size that `grab` gives them.
  const W = Math.min(640, v.videoWidth), H = Math.round(v.videoHeight * W / v.videoWidth);
  if (background?.version === historyBackgroundVersion && background.frame?.p && background.frame?.noise &&
      background.frame.W === W && background.frame.H === H) {
    cachedBackground = { file: edit.file, frame: background.frame };
  }
}

$('startFreshEdit').onclick = async () => {
  if (workspacePhase !== 'history') return;
  reusePreviousBackground(activeEdit);
  const edit = activeEdit, signal = videoSource.signal;
  edit.previous = null;
  applyEditEffects(defaultEditEffects);
  workspacePhase = 'loading';
  ready();
  state('movingChecking');
  const moves = await readCameraMoves(signal);
  if (signal?.aborted || activeEdit !== edit) return;
  workspacePhase = 'ready';
  if (moves) showCameraMoves(true);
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
    setGroundAngle(tilt.degrees, tilt.estimated, tilt.direction ?? 0);
    groundAngleSet = tilt.confirmed;
    reusePreviousBackground(edit);
    showCameraMoves(effects.movingCamera === true);
    // What was said by hand for this video, or found out then, holds.
    cameraAsked = typeof effects.movingCamera === 'boolean';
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

// The colors of the chosen car, for the 3D car that is shown before a video is made. At first they are those of the frame it
// was chosen on. Once the drive was read for this model they are the ones the video will have, which `read` tells.
const carGlimpses = new WeakMap();
function glimpseFilmedCar(model) {
  const car = selectedCar;
  if (!car?.sprite) return null;
  if (!carGlimpses.has(car)) carGlimpses.set(car, { paint: replayPaintPalette(car.sprite.canvas), pictures: new Map() });
  const { paint, pictures } = carGlimpses.get(car);
  if (!pictures.has(model)) pictures.set(model, { paint, picture: replayCutoutLivery(car, model), read: null });
  const glimpse = pictures.get(model);
  const reading = cachedDriveAnalysis?.car === car ? replayLiveries.get(driveTrack?.replayCourse)?.get(model) : null;
  if (reading && glimpse.read !== reading && glimpse.awaited !== reading) {
    glimpse.awaited = reading;
    reading.then(image => {
      if (glimpse.awaited !== reading || !image) return;
      Object.assign(glimpse, { picture: image, read: reading });
      if (selectedCar === car) garage.syncCarTabs();
    }, () => {});
  }
  return glimpse;
}

function confirmCar(box, heading, length, shape, sprite, cropOrigin, mask, frame) {
  releaseSelectedCar(selectedCar);
  cachedDriveAnalysis = null;
  selectedCar = {
    box: { ...box }, heading, sprite, mask, cropOrigin, time: v.currentTime,
    detectedRectangle: fitCarRectangle(sprite, mask, length), groundWorkspace: {},
    introSprite: sprite && cropOrigin ? captureIntroSprite(v, sprite, cropOrigin.x, cropOrigin.y) : null,
    shape: { length, breadth: shape?.breadth ?? Math.min(box.w, box.h, length * .72) },
  };
  estimateFloorTilt(frame);
  applyEstimatedGroundAngle(frame, box);
  refreshSelectedCarRectangle();
  roi = selectedCar.box;
  showCarSelection();
  draw();
  // What it looks for stands still, and the floor under a moving camera is leveled as the video is read.
  if (!$('movingCamera').checked) readTiltFromMotion(selectedCar);
}

// The tilt the chosen car points to, from a quick look through the whole drive: small pictures, a few a second, and in
// each the thing that moves where the car was. It takes a second or so where reading the drive in full takes many, so
// the tilt is there while the car is still being looked at, not only once a video is made. A floor with nothing
// straight on it, like a course mat of curves, has no other way to a tilt before that.
let tiltReading = null;
// Whether the reading ended without a tilt to trust, and whether the slider and the pad were asked for.
let tiltMissed = false, tiltByHand = false;
$('groundAngleManual').onclick = () => {
  tiltByHand = true;
  ready();
};
// The tilt that the floor's lines settled near the car's, which the car's own is then no longer offered in place of.
let tiltFromLines = null;
async function readTiltFromMotion(car) {
  const edit = activeEdit, file = edit?.file;
  tiltMissed = false;
  if (groundAngleSet && !groundAngleEstimated) return;
  if (!file || typeof DriftAudio === 'undefined') {
    tiltMissed = !groundAngleSet;
    return ready();
  }
  const reading = tiltReading = {};
  $('groundAngleProgress').value = 0;
  const current = () => tiltReading === reading && selectedCar === car && activeEdit === edit;
  ready();
  let session;
  try {
    // Three hundred pictures at most, which is what is kept in memory at once.
    const rate = Math.min(15, 300 / v.duration);
    session = await DriftAudio.openFrameExport(file, null, rate);
    if (!session || !current()) return;
    const width = Math.min(200, v.videoWidth), height = Math.round(v.videoHeight * width / v.videoWidth);
    const scale = width / v.videoWidth, pictures = [];
    let index = 0, start = 0;
    const count = Math.max(1, Math.floor(v.duration * rate));
    for await (const decoded of session.frames(count, { picture: { width, height }, canvas: false })) {
      if (!current()) return;
      $('groundAngleProgress').value = Math.min(1, index / count);
      const p = decoded && (decoded.picture?.p ?? decoded.canvas?.getContext('2d').getImageData(0, 0, width, height).data);
      if (p) {
        if (index / rate <= car.time) start = pictures.length;
        pictures.push({ W: width, H: height, p: new Uint8ClampedArray(p), scale });
      }
      index++;
    }
    if (pictures.length < 90) return;
    const step = Math.max(1, Math.floor(pictures.length / 15));
    const background = combineBackgroundFrames(pictures.filter((_, i) => i % step === 0));
    await new Promise(resolve => setTimeout(resolve, 0));
    const at = { x: (car.box.x + car.box.w / 2) * scale, y: (car.box.y + car.box.h / 2) * scale };
    const ends = carSpreadsInPicture(followMovingCar(pictures, background, start, at, scale));
    const found = estimateTiltFromCar(ends, v.videoWidth, v.videoHeight);
    if (!current() || isExporting()) return;
    carTilt = { car, ends, found };
    // As when the drive is read in full: a tilt nobody set by hand gives way, and one set by hand is only offered it.
    const advice = groundAngleEstimated || !groundAngleSet ? carTiltAdvice() : null;
    if (advice) {
      takeCarTilt(advice);
      draw();
    }
  } catch (error) {
    console.warn('Could not read the tilt from the drive:', error);
  } finally {
    try { await session?.close(); } catch {}
    if (tiltReading === reading) {
      tiltReading = null;
      // Found is a tilt the car told steadily, or one that the floor already gave.
      const found = carTilt?.car === car ? carTilt.found : null;
      tiltMissed = !(found && found.steady && found.spread <= .2) && !(groundAngleSet && groundAngleEstimated);
      ready();
    }
  }
}

// Whether the camera of this video moves. That is found out as it is opened, and again around the tap on the car, unless
// it was said by hand.
let cameraAsked = false, cameraRead = null;
// The effect that was chosen before only the smoke could be, for when it is not so after all.
let effectBeforeMoving = null;
function showCameraMoves(moves) {
  $('movingCamera').checked = moves;
  $('studio').classList.toggle('cameraMoves', moves);
  if (moves) {
    effectBeforeMoving ??= $('visualMode').value;
    selectVisualMode('auto');
  } else if (effectBeforeMoving) {
    selectVisualMode(effectBeforeMoving);
    effectBeforeMoving = null;
  }
  draw();
}
$('movingCamera').onchange = event => {
  cameraAsked = true;
  showCameraMoves(event.target.checked);
  ready();
  // The car was chosen without it, as it says nothing under a camera that moves.
  if (!event.target.checked && selectedCar) readTiltFromMotion(selectedCar);
};

// Asked once for a video, from places all over it. It is taken to move only where that is sure, as the other effects are
// not to be had then: every place looks different, and the floor is seen to go within a moment.
async function readCameraMoves(signal) {
  const file = activeEdit.file, { width } = movingCamera.pictureSize(v.videoWidth, v.videoHeight);
  if (cameraRead?.file === file) return cameraRead.moves;
  const places = [.1, .3, .5, .7, .9].map(share => v.duration * share);
  try {
    const moves = await videoSource.withRestoredPosition(async seek => {
      const pictures = [];
      for (const at of places) {
        await seek(at);
        pictures.push(grab(width));
      }
      if (!movingCamera.placesDiffer(pictures)) return false;
      let going = 0;
      for (const [i, at] of places.entries()) {
        await seek(Math.min(v.duration - .001, at + movingCamera.apart / 2));
        if (movingCamera.isGoing(pictures[i], grab(width)) && ++going > 1) return true;
      }
      return false;
    }, signal);
    cameraRead = { file, moves };
    return moves;
  } catch (error) {
    if (!signal?.aborted) console.warn('Could not tell whether the camera moves:', error);
    return false;
  }
}

// The pictures around the shown one tell what moves over the floor where it was tapped. Null for a camera that stands
// still, whose car is looked for in another way.
async function findCarUnderMovingCamera(tap, signal) {
  if (cameraAsked && !$('movingCamera').checked) return null;
  if (!$('movingCamera').checked && !await readCameraMoves(signal)) return null;
  const time = v.currentTime, { width, share } = movingCamera.pictureSize(v.videoWidth, v.videoHeight);
  const car = await videoSource.withRestoredPosition(async seek => {
    // A car that waits for its start is told from the floor only by moments when it has left.
    for (const [reach, step] of [[movingCamera.apart, movingCamera.apart / 3], [1, .1], [2.4, .1]]) {
      const count = Math.round(reach / step), first = time < reach ? 0 : time > v.duration - reach - .01 ? -count * 2 : -count;
      const times = Array.from({ length: count * 2 + 1 }, (_, i) => first + i ? time + (first + i) * step : time).filter(at => at >= 0 && at < v.duration);
      if (reach > movingCamera.apart) state('widenSearch');
      const glance = movingCamera.createGlance();
      for (const at of times) {
        await seek(at);
        glance.add(grab(width));
      }
      const map = glance.map(times.indexOf(time));
      const found = map && movingCamera.findTapped(map, tap.x * share, tap.y * share);
      if (found) return found;
    }
    return null;
  }, signal);
  return { car: car && { x: car.x / share, y: car.y / share, length: car.length / share, breadth: car.breadth / share, axis: car.axis } };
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
    const followed = await findCarUnderMovingCamera(tap, signal);
    if (signal?.aborted) return;
    if (followed) {
      workspacePhase = priorPhase;
      showCameraMoves(true);
      if (!followed.car) {
        ready();
        state('carNotFound');
        return;
      }
      const { x, y, length, breadth, axis } = followed.car, pad = length * .08;
      const w = Math.abs(Math.cos(axis)) * length + Math.abs(Math.sin(axis)) * breadth + pad * 2;
      const h = Math.abs(Math.sin(axis)) * length + Math.abs(Math.cos(axis)) * breadth + pad * 2;
      const left = Math.max(0, x - w / 2), top = Math.max(0, y - h / 2), before = selectedCar;
      confirmDraggedCar({ x: left, y: top, w: Math.min(v.videoWidth, x + w / 2) - left, h: Math.min(v.videoHeight, y + h / 2) - top });
      if (selectedCar && selectedCar !== before) state('movingFound');
      else ready();
      return;
    }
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
  if (mode === 'shift') garage.syncCarTabs();
  for (const key of visualModes) {
    const selected = key === mode;
    const tab = $(key + 'Tab');
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $(key + 'Settings').classList.toggle('hidden', !selected);
  }
  showActiveEffect();
  draw();
}

for (const [index, key] of visualModes.entries()) {
  const tab = $(key + 'Tab');
  tab.onclick = () => {
    selectVisualMode(key);
  };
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
// The car over the chosen frame is the one chosen here.
for (const id of ['shiftCars', 'shiftKits']) $(id).addEventListener('change', () => draw());

// The 3D effect fits the car to the video by itself. Where the fit looks off, the size is set as a share of it.
$('shiftSize').oninput = event => {
  const share = Number(event.target.value);
  if (share === 100) setUiText($('shiftSizeVal'), 'shiftSizeAuto');
  else setUiText($('shiftSizeVal'), 'shiftSizeBy', share);
  draw();
};

const editEffectSliders = ['trailLen', 'trailDensity', 'strobeLen', 'strobeTime', 'chaseCount', 'chaseDist',
  'smokeAmount', 'smokeSensitivity', 'shiftSize'];

// Headlamps that fold away come up as the lights are switched on, and can be folded by hand after that. What was stored before
// that was so has no `replayCarPodsSet`. It held a no for everybody, which only the FD3S had asked for: the lamps of the others
// were always up. Where nobody has told, they are up if the lights are on.
// An FD3S that holds such a no stays folded, and goes on being stored so, until somebody touches its lamps or its lights.
const lampChoice = () => driveReplayViewer.lampsTold ? { replayCarPods: $('replayCarPods').checked, replayCarPodsSet: true } : { replayCarPods: false, replayCarPodsSet: undefined };
const isLampNoOld = ({ replayCarPods: up, replayCarPodsSet: set, replayCarType: type }) => set !== true && type === 'fd3s' && up === false;
function podsUpIn(effects) {
  const { replayCarPods: up, replayCarPodsSet: set, replayCarLights: lights } = effects;
  if (set === true || up === true) return up === true;
  const { mode, shiftPaintId, replayPaintId, replayCarType, replayCarKit } = effects;
  // A car of photos that have them up was shown so, whatever its lights were.
  if (ownBodies.standsUp(mode === 'shift' ? shiftPaintId : replayPaintId, replayCarOf(replayCarType, replayCarKit))) return true;
  return isLampNoOld(effects) ? false : lights ?? true;
}
function readEditEffects() {
  return {
    mode: $('visualMode').value,
    smokeColor: smokeColor.value,
    autoZoom: isAutoZoomEnabled(),
    onboardCuts: $('onboardCuts').checked,
    onboardWipe: $('onboardWipe').checked,
    replayCarSize: Number($('replayCarSize').value),
    replayCarSizeChosen: driveReplayViewer.isCarSizeChosen(),
    replayCarType: $('replayCarType').value,
    replayCarKit: $('replayCarKit').value,
    replayCarWing: $('replayCarWing').value,
    replayPaintId: garage.paintId,
    replayRealColor: $('replayRealColor').checked,
    replayCarLights: $('replayCarLights').checked,
    ...lampChoice(),
    replayBackdrop: $('replayBackdrop').value,
    replayFloor: $('replayFloor').value,
    replayPitMat: $('replayPitMat').value,
    replayEngine: engineVoice.kind,
    replayTires: $('replayTires').checked,
    movingCamera: $('movingCamera').checked,
    rubber: $('tireMarks').checked,
    movingEngine: $('movingEngine').value,
    movingTires: $('movingTires').checked,
    shiftCamera: $('shiftCamera').value,
    shiftPaintId: garage.shiftPaint,
    sliders: Object.fromEntries(editEffectSliders.map(id => [id, $(id).value])),
  };
}

const defaultEditEffects = readEditEffects();

function applyEditEffects(effects) {
  smokeColor.value = effects.smokeColor;
  updateSmokeAmount();
  for (const id of editEffectSliders) {
    const input = $(id);
    // An edit saved before a slider existed leaves it where it starts.
    input.value = effects.sliders[id] ?? defaultEditEffects.sliders[id];
    input.oninput({ target: input });
  }
  // An edit saved before there was a choice was made with the cuts.
  $('shiftCamera').value = effects.shiftCamera ?? 'cuts';
  garage.setShiftPaint(effects.shiftPaintId);
  $('autoZoom').checked = effects.autoZoom;
  // The marks of the tires are asked for. An edit saved while they were laid without asking, as `tireMarks`, had them
  // only under a camera that moves: of a still one it said so too, though there were none in its video.
  $('tireMarks').checked = 'rubber' in effects && effects.rubber !== undefined ? effects.rubber === true
    : effects.movingCamera === true && effects.tireMarks === true;
  $('movingEngine').value = engineSounds.includes(effects.movingEngine) ? effects.movingEngine : 'off';
  $('movingTires').checked = effects.movingTires === true;
  $('onboardCuts').checked = effects.onboardCuts ?? true;
  $('onboardWipe').checked = effects.onboardWipe ?? true;
  applyGarageChoices(effects);
  selectVisualMode(effects.mode);
}

// The car and the room as they were chosen in the garage.
function applyGarageChoices(effects) {
  // Edits saved before sizes were measured count as chosen only if moved from 100%.
  const sizeChosen = effects.replayCarSizeChosen ?? effects.replayCarSize !== 100;
  driveReplayViewer.setCarSize(sizeChosen ? effects.replayCarSize : null);
  // Old edits also stored the default sedan. Only non-default settings prove a choice.
  const legacyPaint = effects.replayRealColor ? 'original' :
    effects.replayCarType && effects.replayCarType !== 'sedan' ? 'auto' : null;
  garage.restorePaint(effects.replayPaintId ?? legacyPaint);
  driveReplayViewer.setCarType(effects.replayCarType);
  driveReplayViewer.setCarKit(effects.replayCarKit);
  driveReplayViewer.setCarWing(effects.replayCarWing);
  driveReplayViewer.setRealColor(effects.replayRealColor ?? false);
  driveReplayViewer.setLights(effects.replayCarLights ?? true);
  driveReplayViewer.setPods(podsUpIn(effects), !isLampNoOld(effects));
  driveReplayViewer.wearLamps(garage.paintId, false);
  driveReplayViewer.setBackdrop(effects.replayBackdrop);
  driveReplayViewer.setFloor(effects.replayFloor);
  showPitMat(effects.replayPitMat);
  chooseEngine(effects.replayEngine);
  chooseTires(effects.replayTires === true);
}
$('png').onclick=()=>{let c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;let z=c.getContext('2d');z.drawImage(v,0,0);paintAfterimages(z,v.currentTime);download(new Promise(r=>c.toBlob(r,'image/png')),'drift-afterimage.png')};
function resetOutput() {
  letGoOfDrive();
  garage.dismissShift();
  driveReplayViewer.setCourse(null);
  releaseReplayClock();
  keptDrive = null;
  forgetReplayVideo();
  outputSourceStart = 0;
  preparedMp4 = null;
  outputPoster = '';
  outputDriveStart = 0;
  $('outputPreview').hidden = true;
  setUiText($('outputPreviewStatus'), '');
  outputAnalysis.close();
  dropOutputSeat();
  $('analyzeOutput').hidden = true;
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
  return isAutoSelected() ? garageSmokeSettings() : null;
}

// The smoke of the garage, which does not wait for the smoke effect to be the one chosen.
function garageSmokeSettings() {
  return { amount: smokeAmount, startAngle: smokeStartAngle, dust: smokeColor.value === 'dust' };
}

function showOutputPreview() {
  outputUrl = URL.createObjectURL(preparedMp4);
  if (outputPoster) outputVideo.poster = outputPoster;
  outputPoster = '';
  outputVideo.src = outputUrl;
  $('outputPreview').hidden = false;
  $('analyzeOutput').hidden = !driveTrack?.replayCourse;
  // The finished video starts by itself. Where the browser lets no sound start without a touch, it starts silent,
  // and the sound is one touch away in the video's own controls.
  outputVideo.muted = false;
  outputVideo.play?.()?.catch(() => {
    outputVideo.muted = true;
    outputVideo.play().catch(() => { outputVideo.muted = false; });
  });
  configureReplay(false);
}

// `direct` gives the drive to the replay also where the original video is not at hand. `clock` also gives it the sound of the
// original video to play on, which the garage needs and a movie made straight from the drive does not.
function configureReplay(direct, clock = !direct) {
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
    const file = activeEdit?.file, background = cachedBackground?.frame, tilt = Number($('groundAngle').value), direction = groundDirection;
    const { signal } = videoSource;
    const loadLivery = model => {
      const drive = loadCourse();
      if (!file || !drive) return null;
      if (!replayLiveries.has(drive)) replayLiveries.set(drive, new Map());
      const readings = replayLiveries.get(drive);
      if (!readings.has(model)) {
        const reading = readReplayLivery({ file, samples, course: drive, projection, tilt, direction, background, model, signal })
          .catch(error => {
            if (signal?.aborted) throw error;
            return null;
          })
          .then(image => {
            signal?.throwIfAborted();
            return image ?? replayCutoutLivery(car, model);
          });
        readings.set(model, reading);
        reading.catch(() => readings.delete(model));
      }
      return readings.get(model);
    };
    const original = file ?? $('file').files[0];
    if (direct || original) {
      if (clock) {
        replayClock.src = replayClockUrl = URL.createObjectURL(original);
        replayReady = { file: original, car, tilt: groundTiltKey() };
        engineVoice.show(original, replayClockUrl, tireSlideOf(loadCourse));
      }
      driveReplayViewer.setCourse(loadCourse, background, replaySmokeSettings(), loadLivery, garageSmokeSettings());
    }
  }
  return loadCourse;
}

// The replay's clock is let go of with the sound it kept time by.
function releaseReplayClock() {
  replayClock.pause();
  replayClock.removeAttribute('src');
  replayClock.load();
  URL.revokeObjectURL(replayClockUrl);
  replayClockUrl = null;
  replayReady = null;
  engineVoice.show(null);
}

outputVideo.onplay = () => replayClock.pause();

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
    const corrected = measureGroundOrientation?.(sprite, track.mask, center, time,
      maskCarBody(frame, sprite, track.mask, backgroundFrame));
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
    // The car's outline as it lies in the picture, whatever tilt the rest was read on: what the tilt itself is found from.
    const outline = detected?.apparentLength !== undefined && Number.isFinite(detected.heading) ? {
      x: detected.x, y: detected.y, length: detected.apparentLength, axis: toDegrees(detected.heading),
      aspectRatio: detected.length / detected.breadth,
      ...maskSpread(sprite, track.mask),
      body: measureCarBody(frame, sprite, track.mask, backgroundFrame),
    } : null;
    const sample = { index: track.samples.length, t: time, x: center.x, y: center.y, heading, travel, speed, pathDistance, drift, outline,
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

// A video that is being made is given up from here: every step of the work reports how far it is, and the report
// is where it learns that it was stopped.
let makeStopped = false;
function leaveIfStopped() {
  if (!makeStopped) return;
  throw Object.assign(new Error('The video was stopped'), { stopped: true });
}
$('stopMake').onclick = () => {
  if (!isExporting() || makeStopped) return;
  makeStopped = true;
  $('stopMake').disabled = true;
  setUiText($('stopMake'), 'stoppingMake');
};

function showWorkProgress(message, value = null, stage = 'prepare', from = 0, to = 100, at = null) {
  leaveIfStopped();
  // On the way into the garage its door shows the preparation, with nothing about drawing a video.
  if (!$('garageLoading').hidden && stage === 'prepare') {
    const door = $('garageLoadingBar');
    door.value = Math.max(door.value, from + (to - from) * (value ?? 0) / 100);
    $('garageLoading').style.setProperty('--open', door.value / 100);
    setUiText($('garageLoadingStep'), message);
  }
  const panel = $('analysisProgress');
  // Over the picture is the viewfinder of the garage: one count for the whole making, and the time being drawn.
  const slate = $('makeSlate');
  if (stage !== workStage) {
    if (stage === 'prepare') workProgressPosition = 0;
    const visibleStage = stage === 'finish' ? 'draw' : stage;
    for (const [name, id] of Object.entries(workStages)) {
      if (name === visibleStage) $(id).setAttribute('aria-current', 'step');
      else $(id).removeAttribute('aria-current');
    }
    panel.setAttribute('data-stage', stage);
    // Each step of the making flashes the viewfinder, as a cut does in the garage.
    slate.dataset.cut = slate.dataset.cut === '1' ? '0' : '1';
    setUiText($('makeSlateStep'), stage === 'finish' ? 'shiftFinishing' : stage === 'draw' ? 'render' : 'prepare');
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
  $('makeSlateCount').textContent = String(Math.floor(workProgressPosition / 2));
  $('makeSlateFill').style.setProperty('--done', String(workProgressPosition / 200));
  $('makeSlateCode').textContent = at === null ? '' : formatTimelineTime(at);
  slate.hidden = false;
  bindUiText(bar, () => bar.setAttribute('aria-valuetext', value === null ? uiText(message) : `${uiText(message)} ${value}%`));
  percent.hidden = value === null;
  if (value !== null) percent.textContent = `${value}%`;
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
      `ms per frame: ${['read', 'track', 'paint', 'write', 'draw'].map(each).filter(Boolean).join(' / ')}`,
    ].join('\n');
    panel.hidden = false;
  },
};

// How the car's pixels are spread in the picture: their variances, in the video's pixels.
function maskSpread(sprite, mask) {
  const { w, count, sumX, sumY, xx, xy, yy } = mask, scale = sprite.w / w;
  return { vx: (xx - sumX ** 2 / count) / count * scale ** 2, vy: (yy - sumY ** 2 / count) / count * scale ** 2,
    vxy: (xy - sumX * sumY / count) / count * scale ** 2 };
}

async function analyzeSourceFrames(session, frameCount, rate, step = 'trackingCar') {
  const width = Math.min(640, v.videoWidth);
  const height = Math.round(v.videoHeight * width / v.videoWidth);
  const trackFrame = createDriveTracker(1 / rate, { analysisOnly: true, measureImageRotation: true });
  const frames = new Map();
  const patches = [];
  let index = 0, lastTimestamp;
  let nextProgressAt = performance.now();
  showWorkProgress(step, 0, 'prepare', 50, 96);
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
      showWorkProgress(step, Math.min(99, Math.round(index / frameCount * 100)), 'prepare', 50, 96);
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

function readCarTilt(frames, car) {
  const ends = carSpreadsInPicture(Array.from(frames.values(), entry => entry.sample?.outline));
  carTilt = { car, ends, found: estimateTiltFromCar(ends, v.videoWidth, v.videoHeight) };
  workTiming.notes.carTilt = carTilt.found
    ? `${carTilt.found.degrees}@${carTilt.found.direction} ${(carTilt.found.spread * 100).toFixed(1)}%` : 'none';
}

// The tilt to offer in place of the one in use, or null: nothing was read from this car, or the two agree.
function carTiltAdvice() {
  if (carTilt?.car !== selectedCar || !selectedCar) return null;
  const degrees = Number($('groundAngle').value) || 0;
  if (tiltFromLines?.degrees === degrees && tiltFromLines.direction === groundDirection) return null;
  return carTiltDiffers(carTilt.found, carTilt.ends, v.videoWidth, v.videoHeight, degrees, groundDirection)
    ? carTilt.found : null;
}

// The car tells the tilt to within some degrees, and the lines of the floor near that tilt tell it exactly.
function takeCarTilt({ degrees, direction }) {
  const lines = estimateLineTiltNear(grabSelectionFrame(960), degrees, direction);
  if (lines) applyGroundEstimate(lines);
  else setGroundAngle(degrees, true, direction);
  tiltFromLines = lines && { degrees: lines.angle, direction: groundDirection };
  refreshSelectedCarRectangle();
}

function showCarTiltAdvice() {
  const advice = canSelectCar() ? carTiltAdvice() : null;
  const offer = $('groundAngleFromCar');
  offer.hidden = !advice;
  if (!advice) return;
  bindUiText(offer, () => {
    const { degrees, direction } = advice;
    offer.textContent = uiText('tiltFromCar', direction ? `${degrees}° ${tiltDirectionText(direction)}` : `${degrees}°`);
  });
}

$('groundAngleFromCar').onclick = () => {
  const advice = carTiltAdvice();
  if (!advice) return;
  setGroundAngle(advice.degrees, true, advice.direction);
  refreshSelectedCarRectangle();
  draw();
};

async function getDriveAnalysis(file, session, frameCount, rate) {
  let tilt = groundTiltKey();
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
  let frames = previous?.version === historyAnalysisVersion && previous.key === key && previous.frames?.size
    ? previous.frames : await analyzeSourceFrames(session, frameCount, rate);
  if (frames !== previous?.frames) {
    readCarTilt(frames, car);
    // A tilt that nobody set by hand gives way to the one the car points to, and the drive is read again on that floor:
    // every angle of it was measured on the floor of the tilt. A tilt set by hand is only offered the car's in its place.
    const advice = groundAngleEstimated || !groundAngleSet ? carTiltAdvice() : null;
    if (advice) {
      const before = tilt;
      takeCarTilt(advice);
      tilt = groundTiltKey();
      workTiming.notes.tilt = `car ${tilt}`;
      // Where the lines say it is the tilt it was read on, it stands as it is.
      if (tilt !== before) frames = await analyzeSourceFrames(session, frameCount, rate, 'trackingCarAgain');
    }
  }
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
  const analysis = cached?.file === file && cached.car === car && cached.tilt === groundTiltKey() ? {
    version: historyAnalysisVersion,
    key: driveAnalysisKey(car, groundTiltKey(), cached.frameCount, cached.rate, cached.sourceStart),
    frames: cached.frames,
  } : null;
  edit.finished = {
    width: v.videoWidth,
    height: v.videoHeight,
    selection: { time, box, shape, heading, mask, cropOrigin, sprite: car.sprite && { x, y, w, h } },
    tilt: { degrees, direction: groundDirection, estimated: groundAngleEstimated, confirmed: groundAngleSet },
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
  // How the headlamps stand goes with every choice: an older drive does not tell it in the way it is read now.
  choice = { ...choice, ...lampChoice() };
  // In the garage of a kept drive the choices belong to that drive, not to the video in the page.
  askDrivePhoto();
  if (keptDrive) return driveCollection.choose(keptDrive.id, choice).catch(error => console.warn('Could not keep the choice:', error));
  // The photo of this video's drive on the wall leads to the garage as it is set now.
  const keptId = keptCourses.get(driveReplayViewer.course);
  if (keptId) driveCollection.choose(keptId, choice).catch(error => console.warn('Could not keep the choice:', error));
  const edit = activeEdit;
  const previous = edit?.finished?.effects;
  if (!previous || Object.entries(choice).every(([name, value]) => previous[name] === value)) return;
  edit.finished = { ...edit.finished, effects: { ...previous, ...choice } };
  return saveFinishedEdit(edit);
}

$('replayCarSize').onchange = () =>
  saveReplayChoice({ replayCarSize: Number($('replayCarSize').value), replayCarSizeChosen: true });
$('replayCarType').onchange = $('replayCarKit').onchange = $('replayCarWing').onchange = () => {
  driveReplayViewer.showCarType();
  return garage.rememberCar();
};
$('replayBackdrop').onchange = event => {
  driveReplayViewer.showBackdrop();
  chooseTires($('replayTires').checked);
  return saveReplayChoice({ replayBackdrop: event.target.value });
};
$('replayFloor').onchange = event => {
  driveReplayViewer.showFloor();
  return saveReplayChoice({ replayFloor: event.target.value });
};
// A mat that is not known here, or none in an older edit, is the first one.
function showPitMat(name) {
  $('replayPitMat').value = Object.hasOwn(replayPitMats, name) ? name : 'echo';
  driveReplayViewer.setPitMat($('replayPitMat').value);
}
$('replayPitMat').onchange = event => {
  showPitMat(event.target.value);
  return saveReplayChoice({ replayPitMat: event.target.value });
};
// Without a known engine in the edit the drive is heard as it was filmed.
function chooseEngine(name) {
  engineVoice.choose(name);
  $('replayEngine').value = engineVoice.kind;
}
$('replayEngine').onchange = event => {
  chooseEngine(event.target.value);
  return saveReplayChoice({ replayEngine: engineVoice.kind });
};
// The tires scream on asphalt and dig on a course of loose earth.
function chooseTires(on) {
  $('replayTires').checked = on;
  engineVoice.chooseTires(!on ? 'off' : replayLaidPlaces[$('replayBackdrop').value]?.dusty ? 'gravel' : 'asphalt');
}
$('replayTires').onchange = event => {
  chooseTires(event.target.checked);
  return saveReplayChoice({ replayTires: event.target.checked });
};
const tireSlideOf = loadCourse => seconds => {
  const course = loadCourse();
  return course ? readTireSlide(course, seconds, outputSourceStart) : null;
};
$('replayCarLights').onchange = event => {
  driveReplayViewer.liftForLights();
  return saveReplayChoice({ replayCarLights: event.target.checked });
};
$('replayCarPods').onchange = event => {
  driveReplayViewer.foldLamps(event.target.checked);
  return saveReplayChoice({ replayCarPods: event.target.checked });
};
$('replayRealColor').onchange = event => garage.changeOriginal(event.target.checked);

// What a course is made of: the reading of each frame, with what the check of the whole drive said about it.
function replaySamplesOf(frames) {
  const samples = [];
  for (const entry of frames.values()) {
    if (!entry.sample) continue;
    const sample = { ...entry.sample, replayAnalysis: entry.correction };
    if (entry.correction && 'headingBeforeImageRotation' in entry.correction) {
      sample.replayHeadingBefore = entry.correction.headingBeforeImageRotation;
    }
    samples.push(sample);
  }
  return samples;
}

function createAnalyzedDriveReplay(frames, analysisOnly = false) {
  const track = createDriveTrack();
  const cached = cachedDriveAnalysis?.frames === frames ? cachedDriveAnalysis : null;
  let course = cached?.course;
  if (course === undefined) {
    course = createReplayCourse(replaySamplesOf(frames), groundProjection, selectedCar, v.videoWidth, v.videoHeight, v.duration);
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

// The picture being drawn is brought into the window when drawing starts.
function bringPreviewIntoView() {
  const preview = $('box');
  const { top, bottom } = preview.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) scrollToPreview(preview, 'instant');
}

function createDriveFrameRenderer(cutaway = null, previewRate = 15) {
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
      // A cut from the car's cameras takes the place of the video.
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
        drawRecordedPreview(ctx.canvas, crop);
        nextPreviewAt = time + 1 / previewRate;
      }
      paintIntroOverlay(ctx, introElapsed);
      if (!introOverlay) paintModeLabel(ctx, labelWidths);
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
    if ($('tireMarks').checked && driveTrack?.replayCourse) {
      driveTrack.rubber = createStillRubber(layStillRubber(driveTrack.replayCourse), canvas.width, canvas.height);
    }
    bringPreviewIntoView();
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
    // A video is drawn as fast as the device can. The picture on the page is refreshed ten times for each second of it.
    const renderer = createDriveFrameRenderer(cutaway, 10);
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
        showWorkProgress('drawingEffects', Math.round(index / frameCount * 100), 'draw', 0, 100, time);
        nextProgressAt = time + .2;
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    if (index !== frameCount) throw new Error('Input ended before all output frames were written');
    workTiming.add('draw', drawBegan);
    workTiming.notes.frames = frameCount;
    const finishBegan = performance.now();
    showWorkProgress('finishingVideo', null, 'finish');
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
    driveTrack?.rubber?.release();
    if (driveTrack) driveTrack.rubber = null;
    releaseIntroOverlay();
    try {
      await session?.close();
    } finally {
      releaseCanvas(canvas);
    }
  }
}

// Smoke for a video whose camera follows the car. The video is read once in small pictures, for how the floor moves in it
// and what moves over the floor. From that the car is followed, its smoke is raised on the floor, and drawn into the video.
// What was read is kept, so that a video made again with other smoke is drawn at once, and one with another car needs only
// the car followed anew.
let movingRead = null;
async function readMovingDrive(session, file, frameCount, rate) {
  if (movingRead?.file !== file || movingRead.rate !== rate || movingRead.frameCount !== frameCount) movingRead = null;
  if (movingRead?.level && movingRead.car === selectedCar) return movingRead.level;
  const car = selectedCar, film = movingRead?.film ?? await readMovingFilm(session, frameCount, rate);
  // About a minute of it stays in a phone's memory. Of a longer video only the drive does. It is kept before the car is
  // followed, as another one is chosen when that fails.
  movingRead = { file, rate, frameCount, film: frameCount < 2400 ? film : null };
  const level = await levelMovingDrive(film, car, rate);
  Object.assign(movingRead, { car, level });
  return level;
}

async function readMovingFilm(session, frameCount, rate) {
  const { width, height } = movingCamera.pictureSize(v.videoWidth, v.videoHeight), reader = movingCamera.createReader(rate);
  let read = 0, lastTimestamp, nextProgressAt = 0;
  for await (const decoded of session.frames(frameCount, { picture: { width, height }, canvas: false })) {
    const fresh = decoded && decoded.timestamp !== lastTimestamp;
    if (fresh) lastTimestamp = decoded.timestamp;
    const began = performance.now();
    reader.add(fresh ? decoded.picture ?? { W: width, H: height, p: decoded.canvas.getContext('2d').getImageData(0, 0, width, height).data } : null);
    workTiming.add('floor', began);
    read++;
    if (performance.now() >= nextProgressAt) {
      showWorkProgress('movingReading', Math.min(99, Math.round(read / frameCount * 100)), 'prepare', 0, 92);
      nextProgressAt = performance.now() + 100;
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  return reader.finish();
}

async function levelMovingDrive(film, car, rate) {
  const { width, height, share } = movingCamera.pictureSize(v.videoWidth, v.videoHeight);
  // The page is drawn meanwhile, and can stop it.
  const rest = async () => {
    showWorkProgress('movingLeveling', null, 'prepare', 92, 100);
    await new Promise(resolve => setTimeout(resolve, 0));
    leaveIfStopped();
  };
  await rest();
  const { box, shape, heading, time } = car, index = Math.max(0, Math.min(film.steps.length - 1, Math.round(time * rate)));
  const x = (box.x + box.w / 2) * share, y = (box.y + box.h / 2) * share, length = shape.length * share;
  const start = (film.maps[index] && movingCamera.findNear(film.maps[index], x, y, length)) ?? { x, y, length, breadth: shape.breadth * share, axis: heading };
  const began = performance.now(), level = await movingCamera.levelFloor(film, index, start, width, height, rest);
  workTiming.add('level', began);
  if (!level) throw Object.assign(new Error('The car could not be followed'), { movingReason: 'movingFailed' });
  workTiming.notes.floor = `${level.tilt}@${level.direction} car ${level.count}/${film.steps.length} lost ${film.lost}`;
  // The maps may not be kept, and of them only the car is needed later.
  const bodies = [];
  for (let i = 0; i < film.steps.length; i++) {
    if (i % 200 === 199) await rest();
    bodies.push(level.found[i] && film.maps[i] ? movingCamera.cutOut(film.maps[i], level.found[i].picture) : null);
  }
  return { ...level, share, bodies, known: level.count / film.steps.length, drive: movingCamera.smoothDrive(level.found, film.steps.length, rate, level.length) };
}

// The marks of the tires, laid on the floor of a video whose camera moves and under the car that drives there.
function createRubberPainter({ drive, found, floors, length, share, bodies }, rate) {
  const tracks = movingCamera.layRubber(drive, found, floors, length, rate);
  const [sheet, small, car] = Array.from({ length: 3 }, () => document.createElement('canvas'));
  const [ink, dots, piece] = [sheet, small, car].map(canvas => canvas.getContext('2d'));
  return (ctx, time, index) => {
    const { width, height } = ctx.canvas, body = bodies[index];
    const pieces = movingCamera.rubberInPicture(tracks, time, floors[index], length, width * share, height * share, body ? null : drive[index]);
    if (!pieces.length) return;
    let left, top;
    if (body) {
      const image = dots.createImageData(body.width, body.height), size = 2 / share;
      body.body.forEach((on, i) => { image.data[i * 4 + 3] = on * 255; });
      small.width = body.width; small.height = body.height;
      dots.putImageData(image, 0, 0);
      left = Math.round(body.left * size); top = Math.round(body.top * size);
      car.width = Math.round(body.width * size); car.height = Math.round(body.height * size);
      piece.drawImage(small, 0, 0, car.width, car.height);
      piece.globalCompositeOperation = 'source-in';
      piece.drawImage(ctx.canvas, left, top, car.width, car.height, 0, 0, car.width, car.height);
    }
    // On a white sheet, where the darker of two pieces stays, they lie over each other without a seam. It is a small
    // one, which softens the marks as it is laid over the picture.
    const scale = Math.min(1, 960 / Math.max(width, height));
    sheet.width = Math.round(width * scale); sheet.height = Math.round(height * scale);
    ink.fillStyle = '#fff';
    ink.fillRect(0, 0, sheet.width, sheet.height);
    ink.globalCompositeOperation = 'darken';
    ink.scale(sheet.width / (width * share), sheet.height / (height * share));
    for (const [band, part] of [['wide', .45], ['narrow', 1]]) for (const { [band]: at, dark } of pieces) {
      const light = Math.round(255 * (1 - dark * part));
      ink.fillStyle = `rgb(${light},${light},${light})`;
      ink.beginPath();
      ink.moveTo(at[0], at[1]);
      for (let i = 2; i < 8; i += 2) ink.lineTo(at[i], at[i + 1]);
      ink.fill();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(sheet, 0, 0, width, height);
    ctx.restore();
    if (body) ctx.drawImage(car, left, top);
  };
}

// The marks of the tires in a video whose camera stands still. The floor does not move in it, so every piece of a mark is
// laid once, on a sheet that is kept to the end of the video and laid over each picture: however long the car slides,
// a picture takes no longer than the one before. The car drives over what it laid before, so it is drawn again on top.
function createStillRubber(tracks, width, height) {
  const [sheet, car] = Array.from({ length: 2 }, () => document.createElement('canvas'));
  const ink = sheet.getContext('2d'), piece = car.getContext('2d'), next = tracks.map(() => 0);
  // A small sheet, which softens the marks as it is laid over the picture. On white, where the darker of two pieces
  // stays, they lie over each other without a seam.
  const scale = Math.min(1, 960 / Math.max(width, height));
  sheet.width = Math.round(width * scale); sheet.height = Math.round(height * scale);
  const across = sheet.width / width, down = sheet.height / height;
  ink.fillStyle = '#fff';
  ink.fillRect(0, 0, sheet.width, sheet.height);
  ink.globalCompositeOperation = 'darken';
  ink.scale(across, down);
  // The part of the sheet that holds marks, in its own pixels.
  let held = null;
  function lay(time) {
    const pieces = stillRubberUntil(tracks, next, time, width, height);
    for (const [band, part] of [['wide', .45], ['narrow', 1]]) for (const { [band]: around, dark } of pieces) {
      const light = Math.round(255 * (1 - dark * part));
      ink.fillStyle = `rgb(${light},${light},${light})`;
      ink.beginPath();
      around.forEach(([x, y], i) => i ? ink.lineTo(x, y) : ink.moveTo(x, y));
      ink.fill();
    }
    for (const { left, top, right, bottom } of pieces) {
      const reach = [Math.max(0, Math.floor(left * across) - 1), Math.max(0, Math.floor(top * down) - 1),
        Math.min(sheet.width, Math.ceil(right * across) + 1), Math.min(sheet.height, Math.ceil(bottom * down) + 1)];
      held = held ? [Math.min(held[0], reach[0]), Math.min(held[1], reach[1]), Math.max(held[2], reach[2]), Math.max(held[3], reach[3])] : reach;
    }
  }
  return {
    // Over the picture of a moment that was just drawn to `ctx` from `source`, in the places of the video.
    paint(ctx, time, source) {
      lay(time);
      if (!held || !sheet.width) return;
      const [left, top, right, bottom] = held, wide = right - left, tall = bottom - top;
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(sheet, left, top, wide, tall, left / across, top / down, wide / across, tall / down);
      ctx.restore();
      // The car as it was cut out of this picture. One that was not found in it is left under the marks.
      const seen = driveTrack?.samples.at(-1), sprite = seen && Math.abs(seen.t - time) < .1 ? seen.sprite : null;
      if (!sprite?.canvas.width) return;
      const x = Math.round(sprite.x - sprite.w / 2), y = Math.round(sprite.y - sprite.h / 2);
      if (x > right / across || y > bottom / down || x + sprite.w < left / across || y + sprite.h < top / down) return;
      car.width = Math.round(sprite.w); car.height = Math.round(sprite.h);
      piece.drawImage(sprite.canvas, 0, 0, car.width, car.height);
      piece.globalCompositeOperation = 'source-in';
      piece.drawImage(source, x, y, car.width, car.height, 0, 0, car.width, car.height);
      ctx.drawImage(car, x, y);
    },
    release() { releaseCanvas(sheet); releaseCanvas(car); },
  };
}

// The engine and the tires asked for over a video whose camera moves, as a file that lasts from the start of the video's
// own on. Null where none are asked for. `silent` tells that there was no sound to make an engine from.
async function makeMovingSound(originalFile, { drive, length }, rate, seconds, start) {
  const engine = $('movingEngine').value, tires = $('movingTires').checked;
  if (!engineSounds.includes(engine) && !tires) return null;
  // Read before the wait, as the rest of what is asked for.
  const ground = smokeColor.value === 'dust' ? 'gravel' : 'asphalt', lengthMm = Number($('carLen').value);
  const filmed = await readFilmedSound(originalFile, seconds), silent = !filmed && engine !== 'off';
  if (!filmed && !tires) return { silent, sound: null };
  const wav = await workEngineSound(filmed ?? new Float32Array(Math.max(1, Math.round(seconds * engineRate))), filmed ? engine : 'off', tires ? {
    ground,
    slide: readMovingSlide(drive, rate, length, lengthMm, seconds, start),
  } : null);
  return { silent, sound: await DriftAudio.encodeSound(new Blob([wav], { type: 'audio/wav' })) };
}

// What to tell once a video whose camera moves is made. `made` is its sound as makeMovingSound gives it or that it failed,
// `done` how the video was closed, `followed` the share of it in which the car was kept.
function movingDoneText(made, done, followed) {
  if (done === 'audioFailed') return done;
  if (made?.failed) return 'movingSoundFailed';
  if (made?.silent) return 'movingNoEngine';
  return done === 'withAudio' && followed < .6 ? 'movingPartly' : done;
}

async function makeMovingSmoke(originalFile) {
  const rate = Number($('rate').value), canvas = document.createElement('canvas');
  canvas.width = v.videoWidth;
  canvas.height = v.videoHeight;
  let session, last = null;
  try {
    session = await DriftAudio.openFrameExport(originalFile, canvas, rate);
    if (!session) throw new Error('This browser cannot write the video frame by frame');
    v.pause();
    frameExportInProgress = true;
    const ctx = canvas.getContext('2d'), frameCount = Math.max(1, Math.ceil(v.duration * rate - .000001));
    const read = await readMovingDrive(session, originalFile, frameCount, rate), { floors, drive, length, share, known: followed } = read;
    const paintRubber = $('tireMarks').checked ? createRubberPainter(read, rate) : null;
    // It is made away from the page while the pictures are drawn. Without it the video keeps its own sound.
    const making = makeMovingSound(originalFile, read, rate, session.sourceStart + v.duration, session.sourceStart).catch(error => {
      console.warn('The sound of the moving camera could not be made:', error);
      return { failed: true };
    });
    const puffs = movingCamera.raiseSmoke(drive, length, {
      amount: smokeAmount, startAngle: smokeStartAngle, dust: smokeColor.value === 'dust', variants: smokeVariants });
    const known = drive.filter((at, i) => at && i % 2 === 0);
    if (known.length > 1) movingDrive = {
      course: { points: known.map(({ x, y, t }) => ({ x: x / length * 100, z: y / length * 100, t })) }, slides: known.map(at => at.slip) };
    bringPreviewIntoView();
    const labels = new Map();
    let written = 0, nextPreviewAt = 0;
    const write = async () => {
      if (performance.now() >= nextPreviewAt) {
        drawRecordedPreview(canvas, null);
        nextPreviewAt = performance.now() + 100;
      }
      await session.addFrame(written++);
    };
    const animate = async (duration, _fps, paint) => {
      const count = Math.max(1, Math.ceil(duration * rate / 1000));
      for (let i = 0; i < count; i++) {
        paint(i === count - 1 && i > 0 ? duration : i * 1000 / rate);
        await write();
      }
    };
    const paintFloor = (time, index) => {
      paintRubber?.(ctx, time, index);
      ctx.save();
      ctx.scale(1 / share, 1 / share);
      const right = canvas.width * share, bottom = canvas.height * share;
      for (const puff of movingCamera.smokeInPicture(puffs, time, floors[index], length)) {
        const { x, y, width, height, alpha } = puff;
        if (alpha <= .008 || width < .5 || x + width < 0 || y + height < 0 || x - width > right || y - height > bottom) continue;
        ctx.globalAlpha = alpha;
        ctx.drawImage(smokeTexture(puff), x - width / 2, y - height / 2, width, height);
      }
      ctx.restore();
    };
    showWorkProgress('creatingVideo');
    await appendIntro(canvas, prepareOutputIntro(canvas), animate);
    const driveStart = written / rate, began = performance.now();
    let index = 0, nextProgressAt = 0;
    for await (const sample of session.frames(frameCount)) {
      if (sample) last = sample.canvas;
      if (!last) throw new Error('No source video frame could be decoded');
      const time = index / rate;
      ctx.drawImage(last, 0, 0, canvas.width, canvas.height);
      paintFloor(time, index);
      paintIntroOverlay(ctx, time * 1000);
      if (!introOverlay) paintModeLabel(ctx, labels);
      await write();
      index++;
      if (time >= nextProgressAt) {
        showWorkProgress('drawingEffects', Math.min(100, Math.round(index / frameCount * 100)), 'draw', 0, 100, time);
        nextProgressAt = time + .2;
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    if (index !== frameCount) throw new Error('Input ended before all output frames were written');
    workTiming.add('draw', began);
    workTiming.notes.frames = frameCount;
    showWorkProgress('finishingVideo', null, 'finish');
    releaseIntroOverlay();
    // The last picture stands while the smoke goes.
    await animate(900, rate, elapsed => {
      ctx.drawImage(last, 0, 0, canvas.width, canvas.height);
      paintFloor((frameCount - 1) / rate + elapsed / 1000, frameCount - 1);
    });
    await appendEndCard(canvas, animate, createEndLine(canvas));
    preparedMp4 = await session.finish();
    const sourceStart = outputSourceStart = session.sourceStart;
    await session.close();
    session = null;
    showWorkProgress('mixingAudio', null, 'finish');
    const waited = performance.now(), made = await making;
    workTiming.add('sound', waited);
    const done = await completeVideoExport(made?.sound ?? originalFile, driveStart, sourceStart);
    setUiText($('progress'), movingDoneText(made, done, followed));
  } finally {
    frameExportInProgress = false;
    movingDrive = null;
    releaseIntroOverlay();
    try {
      await session?.close();
    } finally {
      releaseCanvas(last);
      releaseCanvas(canvas);
    }
  }
}

async function analyzeAndExport(originalFile) {
  try {
    if (await exportFrameByFrame(originalFile)) return;
  } catch (error) {
    if (error?.stopped) throw error;
    console.warn('Frame export failed, falling back to real-time recording:', error);
    workTiming.notes.failed = String(error?.message ?? error).slice(0, 80);
    preparedMp4 = null;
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
  bringPreviewIntoView();
  const renderer = createDriveFrameRenderer();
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
              showWorkProgress('drawingEffects', Math.round(time / v.duration * 100), 'draw', 0, 100, time);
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
      driveTrack?.rubber?.paint(ctx, v.duration, lead);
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

// `drawn` is a picture of the drive made elsewhere, to show in place of the cutouts of the filmed car.
async function appendEndCard(canvas, animate = animateFrames, drawn = null) {
  const { width, height } = canvas;
  const samples = driveTrack?.samples ?? [];
  const course = drawn ? null : createEndCourse(canvas, samples, groundProjection);
  const trail = drawn ?? createEndTrail(canvas, samples, course);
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

// How long the opening card takes to lift off the start of the drive, in seconds.
const introFade = 1;

// The drive of a video whose camera moves, for the lines on its cards.
let movingDrive = null;

// What the cards draw the driven line from.
function outputDrive() {
  if (movingDrive) return movingDrive;
  const course = keptDrive ? driveReplayViewer.course : driveTrack?.replayCourse;
  return course ? driveOnCards(course) : null;
}

function createOutputIntro(canvas) {
  return createIntroCard(canvas, keptDrive ? keptDrive.car : selectedCar, cardWordmark, outputDrive());
}

// The driven line for the closing card, above the wordmark. It is drawn as the card comes in.
function createEndLine(canvas) {
  const { width, height } = canvas, portrait = height >= width;
  const line = createInkLine(canvas, outputDrive(), portrait
    ? { x: width * .09, y: height * .14, w: width * .82, h: height * .56 }
    : { x: width * .14, y: height * .06, w: width * .72, h: height * .52 });
  const sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = height;
  const ctx = sheet.getContext('2d');
  return { canvas: sheet, paint(progress) {
    ctx.clearRect(0, 0, width, height);
    line?.paint(ctx, progress);
  } };
}

function prepareOutputIntro(canvas) {
  const intro = createOutputIntro(canvas);
  introOverlay = { card: intro.card, start: null, duration: introFade * 1000 };
  keepOutputPoster(intro, canvas);
  return intro;
}

// The still shown before the finished video plays.
function keepOutputPoster(intro, canvas) {
  // It is the finished opening, with the whole line drawn.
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

// What the direct 3D effect is made with: the automatic fit, with the car at the slider's share of the fitted size.
function shiftEffectSettings(fitted) {
  const cuts = $('shiftCamera').value === 'cuts';
  return { ...fitted, ...garage.shiftPaintSettings(), scale: fitted.scale * Number($('shiftSize').value) / 100, smoke: true,
    tour: !cuts, cameras: cuts ? ['monitor', 'monitor', 'monitor'] : [] };
}

// Direct creation uses automatic settings. Custom cuts stay in the garage.
// Follow the car through the video, for the drive alone: nothing is drawn or encoded.
async function readDriveForReplay(file) {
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
}

// The garage's own way in: the preparation of a video, and then the drive, without making the video.
// The drive in the garage is kept: all that it was read as, the floor it was driven on, and how the garage was set.
// What is being kept already is not kept a second time. `looks` has, for each drive that is being kept, how to look at it once more.
const keepingDrives = new WeakMap(), looks = new WeakMap();
async function keepShownDrive() {
  if (keptDrive) return keptDrive.id;
  const { course } = driveReplayViewer;
  if (!course) return null;
  if (!keepingDrives.has(course)) keepingDrives.set(course, putDriveAway().finally(() => {
    keepingDrives.delete(course);
    looks.delete(course);
  }));
  return keepingDrives.get(course);
}

// The garage is about to be given to another drive, or to none. One that is still being kept is looked at a last time before
// anything of it changes: it is kept as it was left.
function letGoOfDrive() {
  try {
    looks.get(driveReplayViewer.course)?.();
  } catch (error) {
    console.warn('Could not look at the drive that is being kept:', error);
  }
}

async function putDriveAway() {
  const cached = cachedDriveAnalysis, course = driveReplayViewer.course, car = selectedCar, background = cachedBackground?.frame;
  if (!course || course !== driveTrack?.replayCourse || !car || !background || !cached?.frames || cached.car !== car ||
      cached.tilt !== groundTiltKey()) return null;
  if (keptCards.some(card => card.id === keptCourses.get(course))) return keptCourses.get(course);
  const samples = replaySamplesOf(cached.frames), { videoWidth: width, videoHeight: height, duration } = v;
  const degrees = Number($('groundAngle').value) || 0, direction = groundDirection;
  const guide = degrees > 0 ? groundGuideForTilt(width, height, degrees, direction) : null;
  // Another drive or video may come while this one is put away, so what belongs to this one is taken hold of now.
  const sourceStart = outputSourceStart, file = activeEdit?.file ?? $('file').files[0];
  // How the garage is set for it can still change, until the drive leaves the garage. The photo shows it as it is set.
  const settings = () => ({ effects: readEditEffects(), smoke: replaySmokeSettings(), roomSmoke: garageSmokeSettings() });
  let set = settings(), photo = null;
  const look = () => {
    const before = JSON.stringify(set);
    set = settings();
    if (!photo || JSON.stringify(set) !== before) photo = takeDrivePhoto(course, background);
  };
  looks.set(course, look);
  // The car as it was filmed, for each shape it was read for, and the plain cut-out for the others.
  const liveries = { cutout: replayCutoutLivery(car) };
  for (const [model, reading] of replayLiveries.get(course) ?? []) {
    const name = replayCarNameOf(model), image = await reading.catch(() => null);
    if (name && image) liveries[name] = image;
  }
  // With its colors, now that they are read.
  if (driveReplayViewer.course === course) look();
  // The sound of the drive is kept with it, where the video has one that can be copied. Without it the drive is silent.
  let sound = null;
  try {
    sound = await (await DriftAudio.copyOriginalAudio(file, duration, sourceStart))?.arrayBuffer() ?? null;
  } catch (error) {
    console.warn('The sound of the drive could not be kept:', error);
  }
  // The car cut out of the video, for the opening card of a movie made of the kept drive.
  let cutout = null;
  try {
    const sprite = car.introSprite?.canvas?.width ? car.introSprite : car.sprite;
    const image = sprite?.canvas?.width ? await new Promise(resolve => sprite.canvas.toBlob(resolve, 'image/png')) : null;
    if (image) cutout = { image: await image.arrayBuffer(), w: sprite.w, h: sprite.h, heading: car.heading };
  } catch (error) {
    console.warn('The cut-out of the car could not be kept:', error);
  }
  if (driveReplayViewer.course === course) look();
  // One photo for one video: reading it again, with another tilt or car, takes the place of the photo before.
  const origin = file ? [file.name, file.size, file.lastModified].join('|') : null;
  const id = await driveCollection.save({
    photo, duration: course.duration, peak: driveOnCards(course)?.peak ?? null, origin,
  }, {
    cutout,
    projection: guide && { corners: guide.corners, ratio: guide.ratio, eye: guide.eye }, tilt: { degrees, direction },
    car: { box: car.box, shape: car.shape, heading: car.heading,
      groundRectangle: car.groundRectangle && { usable: car.groundRectangle.usable, length: car.groundRectangle.length } },
    width, height, duration, lengthMm: course.lengthMm, paint: course.paint,
    background: { p: background.p, W: background.W, H: background.H, scale: background.scale },
    liveries, ...set, sound,
  }, samples);
  if (id) {
    keptCourses.set(course, id);
    // The car may have been chosen while all this was put away.
    askDrivePhoto();
    for (const card of keptCards) {
      if (origin && card.origin === origin && card.id !== id) await driveCollection.remove(card.id);
    }
  }
  await readKeptCards();
  return id;
}

// The photo of a drive: the place around it as it was chosen, and in the corner the car on its mat, both as they are in the
// garage. The car on its course is too small to tell one from another by.
function takeDrivePhoto(course, background) {
  const blank = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
  const photo = blank(480, 270), stand = blank(760, 420), ctx = photo.getContext('2d');
  const placed = driveReplayViewer.drawPlaceTo(ctx);
  if (placed) drawDrivePhotoLine(ctx, course, placed);
  else drawDrivePhoto(photo, background, course);
  driveReplayViewer.previewCar(stand, garagePalette(garage.paintId), .5, Number($('replayCarSize').value) / 100 || 1);
  const wide = photo.width * .46, tall = wide * stand.height / stand.width;
  ctx.drawImage(stand, photo.width - wide - 4, photo.height - tall + 6, wide, tall);
  return photo.toDataURL('image/jpeg', .8);
}

// The photo follows what is chosen in the garage: a moment after the last choice, and on the way out at the latest.
let photoDue = false, photoTimer;
function askDrivePhoto() {
  // The drives of a medley only pass through, and have the photo they had.
  if (medleyFrom) return;
  photoDue = true;
  clearTimeout(photoTimer);
  photoTimer = setTimeout(renewDrivePhoto, 900);
}
function renewDrivePhoto() {
  clearTimeout(photoTimer);
  // A car that is only being tried on in the pit is not in the photo. Leaving the pit asks again, or puts it back.
  if (!photoDue || garage.choosing) return;
  const course = keptDrive?.course ?? driveReplayViewer.course, id = keptDrive?.id ?? keptCourses.get(course);
  const background = keptDrive?.background ?? cachedBackground?.frame;
  photoDue = false;
  if (!id || !background) return;
  // The colors of the car are still being read, or the page is busy with a movie.
  if (isExporting() || !driveReplayViewer.dressed || !garage.painted) return askDrivePhoto();
  driveCollection.picture(id, takeDrivePhoto(course, background)).then(readKeptCards)
    .catch(error => console.warn('Could not renew the photo of the drive:', error));
}

async function readKeptCards() {
  try {
    keptCards = await driveCollection.list();
  } catch (error) {
    console.warn('Could not read the kept drives:', error);
    keptCards = [];
  }
  driveReplayViewer.setPhotos(keptCards.slice(0, savedDrivePhotos).map(card => card.photo));
  $('keptGarage').hidden = !keptCards.length;
  showKeptChoice(!$('keptDrives').hidden);
  return keptCards;
}

// On the first page the way into a kept garage is through its photo: they are laid out to choose from.
function showKeptChoice(open) {
  const wall = $('keptDrives');
  open = open && !$('keptGarage').hidden;
  wall.hidden = !open;
  $('keptGarage').setAttribute('aria-expanded', String(open));
  if (!open) {
    if (wall.childElementCount) wall.replaceChildren();
    return;
  }
  wall.replaceChildren();
  const hint = document.createElement('p');
  hint.dataset.i18n = 'keptChoose';
  setUiText(hint, 'keptChoose');
  const head = Object.assign(document.createElement('div'), { className: 'keptHead' });
  const medley = Object.assign(document.createElement('button'), { type: 'button', className: 'medleyStart', onclick: () => garage.playMedley() });
  medley.dataset.i18n = 'medley';
  setUiText(medley, 'medley');
  const about = document.createElement('p');
  about.dataset.i18n = 'medleyHint';
  setUiText(about, 'medleyHint');
  head.append(medley, about, hint);
  wall.append(head);
  for (const card of keptCards) {
    const photo = Object.assign(document.createElement('button'), { type: 'button', className: 'keptPhoto' });
    photo.append(Object.assign(document.createElement('img'), { src: savedPhotoAddress(card.photo), alt: '' }),
      Object.assign(document.createElement('span'), { textContent: drivePhotoCaption(card, uiLanguage) }));
    photo.onclick = async () => {
      if (!await openKeptDrive(card.id)) return;
      showKeptChoice(false);
    };
    wall.append(photo);
  }
}

// A kept drive takes the garage: its course is made again from what was kept, and its own sound keeps its time, or a
// sound of nothing where none was kept.
// In a medley it only passes through: `still` tells whether it is still wanted once it is read, its movie is not prepared
// for, and nothing about it is written.
async function showKeptDrive(id, still = null) {
  const reading = await driveCollection.read(id);
  if (still && !still()) return false;
  const course = reading && savedDriveCourse(reading, reading.samples);
  if (!course) return false;
  const restore = keptDrive?.restore ?? { effects: readEditEffects(), sourceStart: outputSourceStart };
  const sound = reading.sound ? new Blob([reading.sound], { type: 'audio/mp4' }) : null;
  // The car for the opening card of its movies, where its cut-out was kept.
  let car = null;
  try {
    const { image, w, h, heading } = (still ? null : reading.cutout) ?? {};
    const picture = image && await createImageBitmap(new Blob([image], { type: 'image/png' }));
    if (picture) {
      const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
      canvas.getContext('2d').drawImage(picture, 0, 0);
      picture.close?.();
      car = { heading, sprite: { canvas, w, h, x: 0, y: 0 } };
    }
  } catch (error) {
    console.warn('The cut-out of the kept car could not be read:', error);
  }
  letGoOfDrive();
  garage.dismissShift();
  forgetReplayVideo();
  replayClock.pause();
  // The drive before is let go of first. Its place would otherwise be built anew for the choices of this one.
  if (still) {
    driveReplayViewer.setCourse(null);
    releaseCanvas(keptDrive?.car?.sprite.canvas);
  }
  URL.revokeObjectURL(replayClockUrl);
  replayClock.src = replayClockUrl = URL.createObjectURL(sound ?? silentDriveSound(course.duration));
  engineVoice.show(sound, replayClockUrl, tireSlideOf(() => course));
  replayReady = null;
  outputSourceStart = 0;
  keptDrive = { id, restore, sound, car, course, background: reading.background };
  applyGarageChoices({ ...defaultEditEffects, replayCarPods: undefined, replayCarPodsSet: undefined, ...reading.effects });
  const liveries = reading.liveries ?? {};
  driveReplayViewer.setCourse(() => course, reading.background, reading.smoke ?? null,
    model => Promise.resolve(liveries[replayCarNameOf(model)] ?? liveries.cutout ?? null),
    reading.roomSmoke ?? null);
  $('driveReplay').classList.add('keptDrive');
  // Its photo may be older than what was chosen for it.
  askDrivePhoto();
  setUiText($('garageLeave'), 'garageLeaveKept');
  ready();
  return true;
}

// From the wall of one garage into the garage of the drive in the photo, through its door.
async function openKeptDrive(id) {
  if (keptSwitching || isExporting()) return false;
  keptSwitching = true;
  try {
    garage.leave();
    if (!await showKeptDrive(id)) {
      leaveKeptDrive(true);
      return false;
    }
    await garage.enter();
    return true;
  } catch (error) {
    console.warn('Could not open the kept drive:', error);
    leaveKeptDrive(true);
    return false;
  } finally {
    keptSwitching = false;
  }
}

// Out of a kept drive's garage, the page has the garage of its own video again, set as it was.
function leaveKeptDrive(always = false) {
  if (!keptDrive || (keptSwitching && !always)) return;
  const { restore, car } = keptDrive;
  keptDrive = null;
  photoDue = false;
  forgetReplayVideo();
  releaseCanvas(car?.sprite.canvas);
  $('driveReplay').classList.remove('keptDrive');
  setUiText($('garageLeave'), 'garageLeave');
  driveReplayViewer.setCourse(null);
  releaseReplayClock();
  outputSourceStart = restore.sourceStart;
  applyGarageChoices(restore.effects);
  ready();
}

// A medley starts from the photos on the first page, or from those on the wall of a garage, and goes back to them.
function openMedley(inGarage) {
  // While the car still stands there as it was left. What cannot be drawn now is not drawn in the middle of the medley.
  if (inGarage) renewDrivePhoto();
  clearTimeout(photoTimer);
  photoDue = false;
  medleyFrom = { inGarage, id: inGarage ? keptDrive?.id ?? null : null, dust: $('replayRallySmoke').checked };
  // A phone lets a sound be started only in a tap, and after that the same player goes on with others. The first drive is
  // not read yet, so it is started on nothing.
  engineVoice.show(null);
  replayReady = null;
  URL.revokeObjectURL(replayClockUrl);
  replayClock.src = replayClockUrl = URL.createObjectURL(silentDriveSound(1));
  replayClock.play()?.catch(() => {});
  ready();
}

async function closeMedley() {
  const { inGarage, id, dust } = medleyFrom;
  keptSwitching = true;
  try {
    // The window is given back first.
    await null;
    medleyFrom = null;
    let back = Boolean(id) && await showKeptDrive(id);
    if (!back) {
      if (keptDrive) leaveKeptDrive(true);
      else {
        letGoOfDrive();
        driveReplayViewer.setCourse(null);
        releaseReplayClock();
      }
      // The garage of the video in the page is as it was read before.
      if (inGarage && !id) back = Boolean(configureReplay(true, true));
      ready();
    }
    // Whether there is smoke or dust belongs to no drive, and changes with the places that were passed.
    $('replayRallySmoke').checked = dust;
    if (back) {
      await garage.enter(true);
      // The medley may have begun before the drive of the video was kept, or its photo taken anew.
      if (!id) {
        keepDriveSoon();
        askDrivePhoto();
      }
      return garage.openAlbum();
    }
    showKeptChoice(true);
    $('keptGarage').focus({ preventScroll: true });
  } catch (error) {
    console.warn('Could not go back from the medley:', error);
    leaveKeptDrive(true);
  } finally {
    keptSwitching = false;
  }
}

async function removeKeptDrive(id) {
  // The drive whose garage this is goes with its garage.
  if (keptDrive?.id === id) garage.leave();
  const course = driveReplayViewer.course;
  if (course && keptCourses.get(course) === id) droppedCourses.add(course);
  await driveCollection.remove(id);
  return readKeptCards();
}

$('keptGarage').onclick = () => showKeptChoice($('keptDrives').hidden);
readKeptCards();
ownBodies.load();

// How long the walk through the door takes, which the page's style animates.
const garageEnterTime = 1300;
// A drive of the video that is in the garage is kept by itself, unless it is already or was taken down.
function keepDriveSoon() {
  setTimeout(() => {
    const course = driveReplayViewer.course;
    if (!course || droppedCourses.has(course) || keptCourses.has(course) || !driveCollection.available) return;
    keepShownDrive().catch(error => console.warn('Could not keep the drive:', error));
  }, garageEnterTime + 1200);
}

// Tells whether there is a drive to show.
async function prepareGarage() {
  const file = activeEdit?.file ?? $('file').files[0];
  // The garage is always entered through its door, also when the drive was read before and nothing is waited for.
  const prepared = Boolean(keptDrive) || Boolean(replayReady && replayReady.file === file && replayReady.car === selectedCar &&
    replayReady.tilt === groundTiltKey());
  const door = $('garageLoading'), wait = time => new Promise(resolve => setTimeout(resolve, time));
  $('garageLoadingBar').value = 0;
  $('garageLoadingBar').hidden = prepared;
  door.classList.remove('entering', 'opening');
  door.style.setProperty('--open', 0);
  setUiText($('garageLoadingStep'), prepared ? '' : 'preparingVideo');
  door.hidden = false;
  let ready = false;
  try {
    if (prepared) await wait(450);
    ready = prepared || await makeFromVideo(true) === true;
    // A drive that comes into the garage is kept by itself, once the way in is done with. Its photo can be taken down.
    if (ready && !keptDrive) keepDriveSoon();
    if (ready) {
      // The shutter rises the rest of the way, and the way in is through the light behind it.
      $('garageLoadingBar').value = 100;
      door.classList.add('opening');
      door.style.setProperty('--open', 1);
      await wait(760);
    }
    return ready;
  } finally {
    if (ready) {
      door.classList.add('entering');
      setTimeout(() => {
        door.hidden = true;
        door.classList.remove('entering', 'opening');
      }, garageEnterTime);
    } else door.hidden = true;
  }
}

async function makeShiftEffect(file) {
  await readDriveForReplay(file);
  try {
    configureReplay(true);
    const filmed = garage.shiftPaint === 'original';
    if (filmed) showWorkProgress('replayReadingColor');
    const defaults = await driveReplayViewer.prepareShift(selectedCar, filmed);
    if (!defaults) throw new Error(driveReplayViewer.duration ? '3D renderer unavailable' : 'No drive to draw');
    const made = await makeReplayVideo(shiftEffectSettings(defaults), $('shiftRender'));
    preparedMp4 = made?.video;
    const message = await completeVideoExport(file, made?.driveStart, outputSourceStart);
    setUiText($('progress'), message);
  } finally {
    $('shiftRender').hidden = true;
    releaseCanvas($('shiftRender'));
    driveReplayViewer.setCourse(null);
    forgetReplayVideo();
  }
}

$('analyze').onclick = () => makeFromVideo();

// Prepare the video and make it, or with `garageOnly` prepare it and read the drive for the garage.
async function makeFromVideo(garageOnly = false) {
  if (!canSelectCar() || selectionGesture || $('analyze').disabled) return;
  const fileInput = $('file');
  const originalFile = activeEdit?.file ?? fileInput.files[0];
  if (!originalFile || !selectedCar) return;

  setUiText($('progress'), '');
  setUiText($('saveStatus'), '');
  resetOutput();
  releaseIntroOverlay();
  driveTrack = null;
  workStage = undefined;
  workspacePhase = 'exporting';
  makeStopped = false;
  $('stopMake').disabled = false;
  setUiText($('stopMake'), 'stopMake');
  ready();
  clearPendingVideoFrames();
  let finishedPhase = 'ready', stopped = false;
  try {
    state('');
    showWorkProgress('preparingVideo');
    scrollToPreview($('box'), 'instant');
    await holdPreparationPreview();
    await videoSource.reset();
    workTiming.reset();
    workTiming.notes.video = `${v.videoWidth}x${v.videoHeight} ${v.duration.toFixed(1)}s`;
    let began = performance.now();
    const cameraMoves = $('movingCamera').checked;
    if (!cameraMoves && cachedBackground?.file !== originalFile) {
      showWorkProgress('preparingBackground', 0, 'prepare', 0, 25);
      cachedBackground = { file: originalFile, frame: await buildBackground() };
    }
    workTiming.add('background', began);
    backgroundFrame = cameraMoves ? null : cachedBackground.frame;
    began = performance.now();
    if (!cameraMoves && selectedCar.time > .05) {
      showWorkProgress('checkingEarlierFrames', 0, 'prepare', 25, 50);
      selectionPath = await backtrackSelection(selectedCar, backgroundFrame);
    }
    workTiming.add('earlier', began);
    if (cameraMoves) {
      await loadCardWordmark();
      await makeMovingSmoke(originalFile);
    } else if (garageOnly) {
      await readDriveForReplay(originalFile);
      configureReplay(true, true);
    } else if ($('visualMode').value === 'shift') {
      await makeShiftEffect(originalFile);
    } else {
      await loadCardWordmark();
      await analyzeAndExport(originalFile);
    }
    workTiming.show();
    // A step that went on without its sound, or was nearly done, is stopped all the same.
    leaveIfStopped();
    if (preparedMp4) {
      finishedPhase = 'complete';
      rememberFinishedEdit(originalFile);
    }
  } catch (error) {
    stopped = makeStopped;
    if (!stopped) console.error(error);
    resetOutput();
    if (stopped) {
      state('makeStopped');
      setUiText($('progress'), '');
    } else {
    finishedPhase = 'failed';
    if (garageOnly || $('visualMode').value === 'shift') {
      if (error.shiftReason) state(error.shiftReason);
      else setUiText($('setupStatus'), movieFailureText(error), movieFailure(error));
    } else state(error.movingReason ?? 'exportFailed');
    setUiText($('progress'), '');
    }
  } finally {
    makeStopped = false;
    $('analysisProgress').hidden = true;
    $('makeSlate').hidden = true;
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
    }
    ready();
    draw();
  }
  return finishedPhase !== 'failed' && !stopped;
}
connectLanguageControl($('uiLanguage'));
})();
