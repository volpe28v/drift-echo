(()=>{const $=id=>document.getElementById(id),v=$('video'),ov=$('overlay'),o=ov.getContext('2d'),cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true}),pendingVideoFrames=new Set(),nativeVideoFrameCallback=v.requestVideoFrameCallback?.bind(v);if(nativeVideoFrameCallback)v.requestVideoFrameCallback=callback=>{let id=nativeVideoFrameCallback((...args)=>{pendingVideoFrames.delete(id);callback(...args)});pendingVideoFrames.add(id);return id};const clearPendingVideoFrames=()=>{pendingVideoFrames.forEach(id=>v.cancelVideoFrameCallback?.(id));pendingVideoFrames.clear()};let roi=null,mode=null,backgroundFrame=null,backgroundSurface=null,introOverlay=null;
const state=t=>$('setupStatus').textContent=t;
function size(){let r=v.getBoundingClientRect(),box=$('box').getBoundingClientRect();ov.width=Math.round(r.width*devicePixelRatio);ov.height=Math.round(r.height*devicePixelRatio);ov.style.width=r.width+'px';ov.style.height=r.height+'px';ov.style.left=(r.left-box.left)+'px';ov.style.top=(r.top-box.top)+'px';ov.style.right='auto';ov.style.bottom='auto';o.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);draw()}
function pt(e){let r=ov.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*v.videoWidth,y:(e.clientY-r.top)/r.height*v.videoHeight}}
function screen(p){let r=ov.getBoundingClientRect();return{x:p.x/v.videoWidth*r.width,y:p.y/v.videoHeight*r.height}}
const videoSource = createVideoSource(v);
let workspacePhase = 'empty';
let preparedMp4 = null;
let savingVideo = null;
let coverExport = null;
let driveOutputStart = 0;
const coverPicker = createCoverPicker({
  section: $('coverPicker'),
  video: $('coverVideo'),
  slider: $('coverTime'),
  timeValue: $('coverTimeValue'),
  onChange(invalidate = true) {
    if (invalidate && coverExport) {
      coverExport.taggedVideo = null;
      coverExport.skipCover = false;
      $('saveStatus').textContent = '';
    }
    ready();
  },
  onError(error) {
    console.warn(error);
    $('saveStatus').textContent = 'カバーのプレビューを表示できませんでした。カバーを付けずに動画を保存できます。';
  },
});
const isExporting = () => workspacePhase === 'exporting';
const canSelectCar = () => workspacePhase === 'ready' || workspacePhase === 'complete' || workspacePhase === 'failed';
const selectedCars = [];
let carSlot = 0;
let tracks = [];
let dualZoom = null;
let cameraSchedule = null;
let frameExportInProgress = false;
let smokeTextures = null;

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

function updateDualZoom(time) {
  if (!dualZoom) return;
  const enabled = isAutoZoomEnabled() && !v.ended;
  const active = dualZoom.active;
  if (active) {
    const { director, shape } = active.track;
    const shot = director.zoomShot;
    // Keep framing the last confirmed target during tracking gaps until the shot ends.
    const crop = enabled ? director.viewport(time, v.videoWidth, v.videoHeight) : null;
    if (crop) {
      active.crop = frameZoomSubject(crop, shot, shape.breadth);
      return;
    }
    dualZoom.active = null;
    director.zoomShot = null;
    dualZoom.nextZoomAt = time + autoZoomBetweenCuts;
  }
  if (!enabled || time < dualZoom.nextZoomAt || !cameraSchedule?.canStartClose(time)) return;

  let chosen;
  for (const track of tracks) {
    const at = track.director.zoomProposalAt;
    if (at === null || at < dualZoom.nextZoomAt || time - at > .075) continue;
    if (!chosen || track.motion.angle > chosen.motion.angle) chosen = track;
  }
  if (!chosen) return;

  // Only a cut shown on screen consumes the chosen car's zoom opportunity.
  const { x, y, t, drift } = chosen.samples.at(-1);
  const { director, shape } = chosen;
  director.startZoom(time, x, y, t, drift);
  const crop = director.viewport(time, v.videoWidth, v.videoHeight);
  dualZoom.active = { track: chosen, crop: frameZoomSubject(crop, director.zoomShot, shape.breadth) };
  dualZoom.followTrack = chosen;
}

function cameraTrack() {
  return dualZoom ? dualZoom.followTrack : tracks[0];
}

function updateCameraWork(time) {
  if (!cameraSchedule) return;
  updateDualZoom(time);
  if (!isAutoZoomEnabled() || v.ended || cameraSchedule.isWide(time) || cameraTrack()?.director.followShot) return;

  // Start the follow shot on time. The registered box can frame it before tracking locks on.
  let subject = tracks[0];
  let anchor = null;
  for (const track of tracks) {
    const { samples } = track;
    for (let i = samples.length - 1; i >= 0 && time - samples[i].t <= .4; i--) {
      const sample = samples[i];
      if (sample.t > time || !(sample.zoomValid || sample.trackingValid) ||
          sample.x < 0 || sample.x >= v.videoWidth || sample.y < 0 || sample.y >= v.videoHeight) continue;
      if (!anchor || sample.t > anchor.t) {
        subject = track;
        anchor = sample;
      }
      break;
    }
  }
  if (!subject) return;
  const { box } = subject;
  const { x, y, t } = anchor ?? { x: box.x + box.w / 2, y: box.y + box.h / 2, t: time };
  subject.director.startFollow(time, x, y, t);
  if (dualZoom) dualZoom.followTrack = subject;
}

function zoomCropAt(time) {
  if (v.ended || !isAutoZoomEnabled() || cameraSchedule?.isWide(time)) return null;
  if (dualZoom?.active) return dualZoom.active.crop;
  const track = cameraTrack();
  if (!track?.director) return null;
  const { director, shape } = track;
  const closeCrop = director.viewport(time, v.videoWidth, v.videoHeight);
  if (closeCrop) return closeCrop;
  const shot = director.followShot;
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

function makeSmokeTexture(variant) {
  const canvas = document.createElement('canvas');
  const size = canvas.width = canvas.height = 72;
  const ctx = canvas.getContext('2d');
  const lobes = [
    { x: 0, y: 0, rx: .84, ry: .67, opacity: .62 },
    { x: -.31, y: -.09, rx: .53, ry: .37, opacity: .36 },
    { x: .28, y: .10, rx: .58, ry: .42, opacity: .40 },
    { x: -.10, y: .33, rx: .46, ry: .43, opacity: .33 },
    { x: .16, y: -.32, rx: .41, ry: .48, opacity: .29 },
  ];
  ctx.translate(size / 2, size / 2);
  ctx.rotate(variant * 2.15);
  ctx.scale(size / 2, size / 2);
  for (const { x, y, rx, ry, opacity } of lobes) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const mist = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    mist.addColorStop(0, `rgba(239, 241, 243, ${opacity})`);
    mist.addColorStop(.35, `rgba(239, 241, 243, ${opacity * .84})`);
    mist.addColorStop(.7, `rgba(239, 241, 243, ${opacity * .30})`);
    mist.addColorStop(1, 'rgba(239, 241, 243, 0)');
    ctx.fillStyle = mist;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  return canvas;
}

function paintDriftSmoke(ctx, time, opacity) {
  if (opacity <= 0) return;
  for (const track of tracks) {
    if (!track.smoke) continue;
    for (const puff of track.smoke.puffs) {
      const age = time - puff.t;
      if (age < 0 || age >= puff.life) continue;
      const progress = age / puff.life;
      const fade = (1 - progress) ** 1.5;
      const rise = Math.min(1, age / .12);
      const fadeIn = .32 + .68 * rise * rise * (3 - 2 * rise);
      const alpha = puff.alpha * fade * fadeIn * opacity;
      if (alpha <= .008) continue;
      smokeTextures ??= Array.from({ length: 3 }, (_, variant) => makeSmokeTexture(variant));
      const spread = puff.size + puff.growth * (1 - (1 - progress) ** 2);
      const height = spread * .75;
      const x = puff.x + puff.vx * age;
      const y = puff.y + puff.vy * age;
      ctx.globalAlpha = alpha;
      ctx.drawImage(smokeTextures[puff.texture], x - spread / 2, y - height / 2, spread, height);
    }
  }
}

function drawRecordedPreview(canvas) {
  o.save();
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.clearRect(0, 0, ov.width, ov.height);
  o.drawImage(canvas, 0, 0, ov.width, ov.height);
  o.restore();
}

function forEachFollower(samples, time, count, delay, drawFollower, maxGap) {
  for (let car = count; car >= 1; car--) {
    const target = time - car * delay;
    const index = sampleIndexAtOrBefore(samples, target);
    if (index < 0) continue;

    const before = samples[index];
    const after = samples[index + 1];
    const closest = after && after.t <= time && after.t - target < target - before.t ? after : before;
    if (Math.abs(closest.t - target) <= maxGap) drawFollower(closest);
  }
}

function drawFollowers(time, drawFollower) {
  const count = Number($('chaseCount').value);
  const delay = Number($('chaseDist').value) / 10;
  const maxGap = tracks.length === 2 ? .18 : Infinity;
  for (const track of tracks) forEachFollower(track.chase, time, count, delay, drawFollower, maxGap);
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

function updateStrobeTracks(time) {
  for (const track of tracks) {
    if (time >= track.strobe.nextSlot * strobeInterval) {
      collectStrobeStamps(track.strobe, track.samples, time, track.shape.length);
    }
  }
}

function releaseExpiredTrackImages(track, time, { recentSeconds, strobeSeconds, trailLengths }) {
  const { samples, chase, strobe, shape } = track;
  const current = samples.at(-1);
  if (!current) return;

  const recentCutoff = time - recentSeconds;
  // Single-car follow can reuse the last available image before its requested time.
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
  const lifetime = strobeLifetime();
  const length = Number($('strobeLen').value);
  for (const track of tracks) {
    forEachStrobeStamp(track.strobe.stamps, track.samples, time, v.duration, {
      lifetime, maxDistance: track.shape.length * length,
    }, drawStamp);
  }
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
  if (frameExportInProgress || !v.videoWidth) return;
  o.clearRect(0, 0, ov.width, ov.height);
  if (isExporting()) {
    const time = typeof mediaTime === 'number' ? mediaTime : v.currentTime;
    paintDriveFrame(o, time, { opacity, preview: true });
    return;
  }

  for (let i = 0; i < Math.max(selectedCars.length, carSlot + 1); i++) {
    const box = i === carSlot ? roi : selectedCars[i]?.box;
    if (!box) continue;
    const a = screen(box), b = screen({ x: box.x + box.w, y: box.y + box.h });
    o.save();
    o.strokeStyle = i === 0 ? '#b7ff3c' : '#45ebff';
    o.lineWidth = 2;
    o.setLineDash(i === carSlot ? [7, 5] : []);
    o.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    o.fillStyle = '#242722';
    o.fillRect(a.x, a.y, 22, 20);
    o.fillStyle = o.strokeStyle;
    o.font = 'bold 14px system-ui, sans-serif';
    o.fillText(String(i + 1), a.x + 6, a.y + 15);
    o.restore();
  }
}

function angleColor(a){let n=Math.min(1,Math.abs(a||0)/65);return `hsl(${190-n*185} 95% 60%)`}
$('file').onchange = async event => {
  const fileInput = event.target;
  const file = fileInput.files[0];
  if (!file || isExporting()) return;
  workspacePhase = 'loading';
  resetCameraTimeline();
  releaseAnalysisImages();
  tracks = [];
  for (const car of selectedCars) releaseSprite(car.sprite);
  selectedCars.length = 0;
  carSlot = 0;
  manualBoxStart = roi = null;
  preparedMp4 = null;
  resetCoverExport();
  setMode(null);
  $('saveStatus').textContent = $('progress').textContent = '';
  $('fileName').textContent = file.name + ' / ' + (file.size / 1048576).toFixed(1) + ' MB';
  $('empty').classList.add('hidden');
  v.classList.remove('hidden');
  state('動画を読み込み中…');
  const loading = videoSource.open(file);
  const signal = videoSource.signal;
  try {
    await loading;
    if (signal?.aborted) return;
    size();
    workspacePhase = 'ready';
    setMode('tap');
  } catch (error) {
    if (signal?.aborted) return;
    console.warn(error);
    workspacePhase = 'empty';
    ready();
    fileInput.value = '';
    $('empty').classList.remove('hidden');
    v.classList.add('hidden');
    state('動画を読み込めませんでした。動画ファイルを選び直してください。');
  }
};
window.addEventListener('resize', size);
new ResizeObserver(size).observe(v);
v.addEventListener('timeupdate', () => {
  if (!isExporting() || !isAutoSelected()) draw();
});
v.addEventListener('seeked', () => {
  if (!isExporting()) draw();
});
let manualBoxStart = null;
function setMode(next) {
  mode = next;
  $('boxBtn').textContent = next === 'box' ? 'タップで指定' : '手動で囲む';
  if (next === 'tap') state(`${carSlot + 1}台目の中央を1回タップしてください。`);
  if (next === 'box') state(`${carSlot + 1}台目の車体全体を囲んでください。`);
  ready();
}

function ready() {
  const selectable = canSelectCar() && Boolean(mode);
  $('box').classList.toggle('calibrate', selectable);
  $('box').classList.toggle('manual-box', selectable && mode === 'box');
  $('boxBtn').hidden = workspacePhase === 'empty' || workspacePhase === 'loading';
  $('boxBtn').disabled = !selectable;
  $('file').disabled = isExporting();
  $('analyze').disabled = !selectable || mode !== 'tap' || !selectedCars[carSlot];
  const saving = savingVideo !== null;
  coverPicker.locked = saving;
  $('webm').disabled = !preparedMp4 || isExporting() || saving || coverPicker.pending;
  $('webm').textContent = (coverExport?.skipCover || (coverExport && !coverPicker.pending && !coverPicker.hasFrame))
    ? 'カバーなしで動画を保存' : '動画を保存';
  $('saveCover').hidden = !coverPicker.visible;
  $('saveCover').disabled = saving || !coverPicker.hasFrame;
  $('png').disabled = $('csv').disabled = !selectable || !tracks.some(track => track.samples.length);
  $('firstCarBtn').hidden = !selectedCars[0] || carSlot === 0;
  $('secondCarBtn').hidden = !selectedCars[0] || carSlot === 1;
  $('secondCarBtn').textContent = selectedCars[1] ? '2台目を指定' : '2台目を追加';
  $('removeCarBtn').hidden = !selectedCars[1] && carSlot !== 1;
  $('removeCarBtn').textContent = selectedCars[1] ? '2台目を外す' : '2台目の指定をやめる';
  for (const id of ['firstCarBtn', 'secondCarBtn', 'removeCarBtn']) $(id).disabled = !selectable;
}

function selectCarSlot(index) {
  carSlot = index;
  roi = selectedCars[index]?.box ?? null;
  manualBoxStart = null;
  setMode('tap');
  draw();
}

$('firstCarBtn').onclick = () => selectCarSlot(0);
$('secondCarBtn').onclick = () => selectCarSlot(1);
$('removeCarBtn').onclick = () => {
  releaseSprite(selectedCars[1]?.sprite);
  selectedCars.length = 1;
  selectCarSlot(0);
};

function grabSelectionFrame() {
  const scale = Math.min(1, 360 / Math.max(v.videoWidth, v.videoHeight));
  return grab(Math.max(1, Math.round(v.videoWidth * scale)));
}

function captureSelectionSprite(frame, car) {
  const canvas = document.createElement('canvas');
  canvas.width = car.w;
  canvas.height = car.h;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(car.w, car.h);
  for (const index of car.pixels) {
    const x = index % frame.W - car.left;
    const y = Math.floor(index / frame.W) - car.top;
    const target = (y * car.w + x) * 4;
    const source = index * 4;
    image.data[target] = frame.p[source];
    image.data[target + 1] = frame.p[source + 1];
    image.data[target + 2] = frame.p[source + 2];
    image.data[target + 3] = 235;
  }
  ctx.putImageData(image, 0, 0);
  return {
    canvas, x: (car.left + car.w / 2) / frame.scale, y: (car.top + car.h / 2) / frame.scale,
    w: car.w / frame.scale, h: car.h / frame.scale,
  };
}

function confirmCar(box, heading, length, shape, sprite) {
  const other = selectedCars[1 - carSlot]?.box;
  if (other) {
    const overlapWidth = Math.max(0, Math.min(box.x + box.w, other.x + other.w) - Math.max(box.x, other.x));
    const overlapHeight = Math.max(0, Math.min(box.y + box.h, other.y + other.h) - Math.max(box.y, other.y));
    if (overlapWidth * overlapHeight >= .60 * Math.min(box.w * box.h, other.w * other.h)) {
      releaseSprite(sprite);
      roi = selectedCars[carSlot]?.box ?? null;
      setMode('tap');
      state('登録済みの車に重なっています。別の車をタップするか、車体を囲んでください。');
      draw();
      return;
    }
  }
  releaseSprite(selectedCars[carSlot]?.sprite);
  selectedCars[carSlot] = {
    box: { ...box }, heading, sprite,
    shape: { length, breadth: shape?.breadth ?? Math.min(box.w, box.h, length * .72) },
  };
  roi = selectedCars[carSlot].box;
  setMode('tap');
  state(`${carSlot + 1}台目を認識しました。`);
  draw();
}

async function detectCarAt(tap) {
  const signal = videoSource.signal;
  const time = v.currentTime;
  const priorPhase = workspacePhase;
  workspacePhase = 'detecting';
  setMode(null);
  state('前後のフレームから車体の輪郭を探しています…');
  draw();
  try {
    const reference = grabSelectionFrame();
    const selection = createCarSelection(reference, tap);
    const car = await videoSource.withRestoredPosition(async seek => {
      const stages = selectionSearchStages(time, v.duration);
      for (const [stage, times] of stages.entries()) {
        if (!times.length) continue;
        if (stage > 0) state('探索範囲を広げて車体の輪郭を探しています…');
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
      setMode('tap');
      state('輪郭を見つけられませんでした。車体をタップし直すか、手動で囲んでください。');
      return;
    }
    const s = reference.scale;
    const padX = Math.max(2, car.w * .045), padY = Math.max(2, car.h * .045);
    const x = Math.max(0, (car.left - padX) / s);
    const y = Math.max(0, (car.top - padY) / s);
    const w = Math.min(v.videoWidth, (car.left + car.w + padX) / s) - x;
    const h = Math.min(v.videoHeight, (car.top + car.h + padY) / s) - y;
    confirmCar({ x, y, w, h }, car.heading, car.length, { length: car.length, breadth: car.breadth },
      captureSelectionSprite(reference, car));
  } catch (error) {
    if (signal?.aborted) return;
    console.warn(error);
    workspacePhase = priorPhase;
    setMode('tap');
    state('前後の画像を読み込めませんでした。車体をタップし直すか、手動で囲んでください。');
  }
}

$('boxBtn').onclick = () => {
  manualBoxStart = null;
  roi = selectedCars[carSlot]?.box ?? null;
  setMode(mode === 'box' ? 'tap' : 'box');
  draw();
};
ov.onpointerdown = event => {
  if (!canSelectCar() || !event.isPrimary) return;
  const point = pt(event);
  if (mode === 'tap') {
    void detectCarAt(point);
  } else if (mode === 'box') {
    manualBoxStart = point;
    ov.setPointerCapture(event.pointerId);
  }
};
ov.onpointermove = event => {
  if (!manualBoxStart || mode !== 'box' || !event.isPrimary) return;
  const point = pt(event);
  const x = Math.max(0, Math.min(v.videoWidth, point.x));
  const y = Math.max(0, Math.min(v.videoHeight, point.y));
  roi = { x: Math.min(manualBoxStart.x, x), y: Math.min(manualBoxStart.y, y),
    w: Math.abs(manualBoxStart.x - x), h: Math.abs(manualBoxStart.y - y) };
  draw();
};
ov.onpointerup = event => {
  if (!manualBoxStart || !event.isPrimary) return;
  ov.onpointermove(event);
  manualBoxStart = null;
  if (!roi || roi.w < 5 || roi.h < 5) {
    roi = selectedCars[carSlot]?.box ?? null;
    draw();
    return;
  }
  try {
    const frame = grab();
    const center = { x: roi.x + roi.w / 2, y: roi.y + roi.h / 2 };
    const capture = { box: roi };
    const sprite = captureSprite(frame, center, undefined, capture);
    const detected = fitCarRectangle(sprite, capture.mask);
    const rectangle = detected?.usable ? detected : null;
    const heading = rectangle?.heading ?? estimateBodyAxis(frame, center, roi);
    confirmCar(roi, heading, rectangle?.length ?? Math.max(roi.w, roi.h) * .88, rectangle, sprite);
  } catch (error) {
    console.warn(error);
    roi = selectedCars[carSlot]?.box ?? null;
    draw();
    state('このフレームを読み取れませんでした。囲み直してください。');
  }
};
ov.onpointercancel = () => {
  manualBoxStart = null;
  roi = selectedCars[carSlot]?.box ?? null;
  draw();
};
function grab(maxWidth = 640, source = v) {
  const W = Math.min(maxWidth, v.videoWidth);
  const H = Math.round(v.videoHeight * W / v.videoWidth);
  if (cv.width !== W) cv.width = W;
  if (cv.height !== H) cv.height = H;
  cx.clearRect(0, 0, W, H);
  cx.drawImage(source, 0, 0, W, H);
  return { W, H, p: cx.getImageData(0, 0, W, H).data, scale: W / v.videoWidth };
}
function captureSprite(frame, position, time, capture, rival) {
  const pixels = captureSpritePixels(frame, position, time, capture, { backgroundFrame, rival });
  if (!pixels) return null;
  const { image: { data, width, height }, ...geometry } = pixels;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return { canvas, ...geometry };
}

function waitFrame(){return new Promise(r=>v.requestVideoFrameCallback?r(v.requestVideoFrameCallback(()=>r())):setTimeout(r,10))}
$('csv').onclick = () => {
  const multipleCars = tracks.length > 1;
  const header = 'time_s,x_px,y_px,heading_deg,travel_deg,drift_deg,speed_px_s,scale_speed_kmh,quality';
  const rows = tracks.flatMap((track, index) => track.samples.map(row => {
    const pxPerMm = track.shape.length / Number($('carLen').value);
    const values = [row.t, row.x, row.y, row.heading * 180 / Math.PI, row.travel * 180 / Math.PI,
      row.drift, row.speed, row.speed / pxPerMm * 28 * .0036, row.quality].map(value => Number(value).toFixed(3));
    return multipleCars ? [index + 1, ...values].join(',') : values.join(',');
  }));
  download(new Blob([[multipleCars ? 'car,' + header : header, ...rows].join('\n')], { type: 'text/csv' }), 'drift-dna.csv');
};
function download(b,n){if(b instanceof Promise){b.then(x=>download(x,n));return}let a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
async function saveVideo(blob, name) {
  const file = new File([blob], name, { type: 'video/mp4' });
  const share = { files: [file], title: 'DRIFT ECHO' };
  if (navigator.share && navigator.canShare?.(share)) {
    if (navigator.userActivation?.isActive === false) return 'ready';
    try {
      await navigator.share(share);
      return 'shared';
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled';
    }
  }
  download(blob, name);
  return 'downloaded';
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
    for (const track of tracks) {
      const limit = track.shape.length * multiplier;
      if (limit <= 0) continue;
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
  $('trailLenVal').textContent = `車体 ${event.target.value} 台分`;
  draw();
};
$('trailDensity').oninput = event => {
  const labels = ['極薄', 'かなり薄い', '薄い', '標準', '濃い', '連続写真'];
  $('trailDensityVal').textContent = labels[event.target.value];
  draw();
};
$('chaseDist').oninput = event => {
  $('chaseDistVal').textContent = `${(Number(event.target.value) / 10).toFixed(1)} 秒間隔`;
  draw();
};
$('chaseCount').oninput = event => {
  $('chaseCountVal').textContent = `${event.target.value} 台`;
  draw();
};
$('smokeAmount').oninput = () => {
  const input = $('smokeAmount');
  const [label, amount] = smokeAmountLevels[Number(input.value) - 1];
  smokeAmount = amount;
  input.setAttribute('aria-valuetext', label);
  $('smokeAmountVal').textContent = label;
};

const smokeAmountLevels = [
  ['最少', .45], ['少なめ', .70], ['標準', 1], ['多め', 1.28], ['最大', 1.58],
];
let smokeAmount = smokeAmountLevels[Number($('smokeAmount').value) - 1][1];

const smokeSensitivityLevels = [
  ['かなり出にくい', 23], ['出にくい', 19], ['標準', 14], ['出やすい', 10], ['かなり出やすい', 7],
];
const smokeSensitivity = $('smokeSensitivity');
let smokeStartAngle = smokeSensitivityLevels[Number(smokeSensitivity.value) - 1][1];
smokeSensitivity.oninput = () => {
  const [label, startAngle] = smokeSensitivityLevels[Number(smokeSensitivity.value) - 1];
  smokeStartAngle = startAngle;
  smokeSensitivity.setAttribute('aria-valuetext', label);
  $('smokeSensitivityVal').textContent = label;
};

const visualModes = ['auto', 'trail', 'strobe', 'chase'];
function selectVisualMode(mode) {
  $('visualMode').value = mode;
  for (const key of visualModes) {
    const selected = key === mode;
    const tab = $(key + 'Tab');
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $(key + 'Settings').classList.toggle('hidden', !selected);
  }
  draw();
}

for (const [index, key] of visualModes.entries()) {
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
$('autoZoom').onchange = () => draw();
$('strobeLen').oninput = event => {
  $('strobeLenVal').textContent = `車体 ${event.target.value} 台分`;
  draw();
};
$('strobeTime').oninput = event => {
  $('strobeTimeVal').textContent = `${Number(event.target.value)} 秒`;
  draw();
};
selectVisualMode($('visualMode').value);
$('png').onclick=()=>{let c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;let z=c.getContext('2d');z.drawImage(v,0,0);paintAfterimages(z,v.currentTime);download(new Promise(r=>c.toBlob(r,'image/png')),'drift-afterimage.png')};
function resetCoverExport() {
  coverExport?.controller.abort();
  coverExport = null;
  coverPicker.close();
  savingVideo = null;
}

$('saveCover').onclick = async () => {
  const selection = coverExport;
  if (!selection || $('saveCover').disabled) return;
  savingVideo = preparedMp4;
  ready();
  try {
    const image = await coverPicker.image();
    if (coverExport !== selection) return;
    download(image, 'drift-echo-cover.jpg');
    $('saveStatus').textContent = 'カバー画像のダウンロードを開始しました。';
  } catch (error) {
    console.warn(error);
    if (coverExport === selection) $('saveStatus').textContent = 'カバー画像を保存できませんでした。';
  } finally {
    if (coverExport === selection) {
      savingVideo = null;
      ready();
    }
  }
};

$('webm').onclick = async () => {
  const video = preparedMp4;
  const selection = coverExport;
  if (!video || $('webm').disabled) return;
  const status = $('saveStatus');
  savingVideo = video;
  ready();
  status.textContent = '';
  try {
    if (selection && coverPicker.hasFrame && !selection.skipCover && !selection.taggedVideo) {
      status.textContent = '選んだカバーを動画に追加中…';
      try {
        const image = await coverPicker.image();
        selection.taggedVideo = await DriftAudio.addVideoCover(video, image, selection.controller.signal);
      } catch (error) {
        if (selection.controller.signal.aborted) return;
        console.warn(error);
        selection.skipCover = true;
        status.textContent = '動画にカバーを追加できませんでした。カバー画像は別に保存できます。';
        return;
      }
    }
    if (preparedMp4 !== video) return;
    const result = await saveVideo(selection?.taggedVideo ?? video, 'drift-afterimage.mp4');
    if (preparedMp4 !== video) return;
    if (selection && result !== 'ready') selection.taggedVideo = null;
    status.textContent = {
      shared: '保存先への受け渡しが完了しました。',
      downloaded: 'ダウンロードを開始しました。',
      cancelled: '保存をキャンセルしました。',
      ready: '動画の準備ができました。もう一度「動画を保存」を押して保存先を選んでください。',
    }[result];
  } catch (error) {
    console.warn(error);
    if (preparedMp4 === video) status.textContent = '動画を保存できませんでした。もう一度お試しください。';
  } finally {
    if (savingVideo === video) savingVideo = null;
    ready();
  }
};
function carChroma(sprite) {
  if (!sprite) return null;
  const { canvas } = sprite;
  const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;
    r += pixels[i];
    g += pixels[i + 1];
    b += pixels[i + 2];
  }
  const total = r + g + b;
  return total ? [r / total, g / total, b / total] : null;
}

function updateCarEffects(track, sample) {
  const { motion, director, smoke, samples } = track;
  motion.update(sample, sample.trackingValid);
  director.update(sample, motion, samples, {
    zoomEnabled: isAutoZoomEnabled(),
    canStartZoom: cameraSchedule?.canStartClose(sample.t),
  });
  smoke.update(samples, motion.angle, motion.length, sample.trackingValid,
    isAutoSelected() && motion.driveStartedAt !== null, smokeAmount, smokeStartAngle);
}

function createDriveTracker(interval) {
  const twoCars = selectedCars.length === 2;
  cameraSchedule = new CameraSchedule(v.duration);
  dualZoom = twoCars ? { active: null, followTrack: null, nextZoomAt: -Infinity } : null;
  const driveTracks = selectedCars.map(({ box, shape, heading, sprite }) => ({
    box, shape, heading, samples: [], chase: [], spriteReleaseIndex: 0,
    strobe: { stamps: [], nextSlot: 1, expiredCount: 0 },
    chroma: twoCars ? carChroma(sprite) : null,
    lastFront: { heading, t: 0, turnRate: 0 }, vx: 0, vy: 0,
    motion: new DriftMotion(shape.length),
    director: new AutoDirector(shape.length, v.videoWidth, v.videoHeight, twoCars), smoke: new DriftSmoke(),
  }));
  tracks = driveTracks;
  const observeCars = createCarObserver(driveTracks, interval, backgroundFrame);

  return (time, source) => {
    const frame = grab(640, source);
    const observations = observeCars(frame, time);
    for (const [i, track] of driveTracks.entries()) {
      const car = observations[i];
      if (!car) continue;
      const carLength = track.shape.length;
      const previous = track.samples.at(-1);
      const priorHeading = previous?.heading ?? track.heading;
      const rival = observations[1 - i];
      const nearRival = rival && Math.hypot(car.x - rival.x, car.y - rival.y) < carLength * 1.45 ? rival : null;
      const sprite = captureSprite(frame, { ...car, heading: priorHeading }, time, track, nearRival);
      const detected = fitCarRectangle(sprite, track.mask, carLength);
      if (twoCars && (!sprite || (car.recovered && !detected?.apparentLength))) {
        releaseSprite(sprite);
        track.mask = null;
        continue;
      }
      const rectangle = detected?.usable ? detected : null;
      const center = rectangle ?? car;
      const elapsed = previous ? time - previous.t : interval;
      const interrupted = twoCars && (car.recovered || elapsed > .18);
      const measuredTravel = interrupted ? undefined : measureTravel(track.samples, time, center, carLength);
      const pose = followCarRectangle(rectangle, track.lastFront, time);
      const heading = measuredTravel === undefined ? pose.heading
        : headingAlongTravel(detected?.heading ?? pose.heading, measuredTravel, pose.heading);
      if (pose.reliable) track.lastFront = { heading, t: time, turnRate: pose.turnRate };
      const dx = previous && !interrupted ? center.x - previous.x : 0;
      const dy = previous && !interrupted ? center.y - previous.y : 0;
      const vx = dx / elapsed, vy = dy / elapsed;
      const speed = Math.hypot(vx, vy);
      const travel = measuredTravel ?? previous?.travel ?? heading;
      const drift = measuredTravel === undefined ? 0
        : Math.max(-90, Math.min(90, normalizeAngle(heading - measuredTravel) * 180 / Math.PI));
      const pathDistance = (previous?.pathDistance ?? 0) + Math.hypot(dx, dy);
      const trackingValid = sprite !== null && measuredTravel !== undefined;
      const sample = { index: track.samples.length, t: time, x: center.x, y: center.y, heading, travel, speed, pathDistance, drift,
        quality: car.n, vx, vy, sprite, trackingValid, apparentLength: detected?.apparentLength,
        zoomValid: !interrupted && detected?.apparentLength !== undefined &&
          center.x >= 0 && center.x < v.videoWidth && center.y >= 0 && center.y < v.videoHeight };
      track.samples.push(sample);
      if (twoCars) {
        track.vx = interrupted ? 0 : track.vx + (vx - track.vx) * .55;
        track.vy = interrupted ? 0 : track.vy + (vy - track.vy) * .55;
      }
      updateCarEffects(track, sample);
      if (sprite) track.chase.push(sample);
    }
  };
}

async function completeVideoExport(originalFile, driveStart, sourceStart = 0) {
  let message;
  if (!preparedMp4?.size || driveStart === undefined) {
    preparedMp4 = null;
    throw new Error('No recording of the source video');
  }
  driveOutputStart = driveStart;
  // Keep the video available even if the source audio format is unsupported.
  $('progress').textContent = '元の音声を合成中…';
  try {
    const withAudio = await DriftAudio.addOriginalAudio(preparedMp4, originalFile, driveStart, v.duration, sourceStart);
    if (withAudio) preparedMp4 = withAudio;
    message = withAudio ? '音声付きの動画を保存できます。' : '元動画に音声トラックがありません。動画を保存できます。';
  } catch (error) {
    console.warn('Audio could not be added:', error);
    message = '元動画の音声を合成できませんでした。無音の動画を保存できます。';
  }
  return message;
}

function createFramePacer(rate) {
  const interval = 1000 / rate;
  let nextFrameAt;
  return async () => {
    const now = performance.now();
    const deadline = nextFrameAt ?? now;
    if (deadline > now) await new Promise(resolve => setTimeout(resolve, deadline - now));
    // Avoid a burst of fast preview frames after a slow decode or encode.
    nextFrameAt = Math.max(deadline + interval, performance.now() + interval * .75);
  };
}

function resetCameraTimeline() {
  const section = $('cameraTimeline');
  section.hidden = true;
  section.open = false;
  section.querySelector('.cameraTimelineBar').replaceChildren();
  section.querySelector('.cameraTimelineDetail').textContent = '';
}

function selectCoverFromTimeline(time) {
  void coverPicker.select(driveOutputStart + time);
}

function createDriveFrameRenderer(timeline = null) {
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
      updateStrobeTracks(time);
      updateCameraWork(time);
      for (const track of tracks) releaseExpiredTrackImages(track, time, imageRetention);
      const crop = zoomCropAt(time);
      const zoom = crop?.zoom ?? 1;
      const zoomChanged = zoom !== previousZoom;
      previousZoom = zoom;
      return { time, crop, zoomChanged, previewDue: zoomChanged || time + .0001 >= nextPreviewAt };
    },

    paintRecording(ctx, { time, crop, previewDue }, { source = v, copyPreview, introElapsed }) {
      paintDriveFrame(ctx, time, { source, crop });
      const previewPainted = copyPreview && previewDue;
      if (previewPainted) {
        // The recorded title and mode label stay off the live preview.
        drawRecordedPreview(ctx.canvas);
        nextPreviewAt = time + 1 / 15;
      }
      paintIntroOverlay(ctx, introElapsed);
      if (!introOverlay) paintModeLabel(ctx, labelWidths);
      timeline?.record(time, crop);
      return previewPainted;
    },

    paintLivePreview(time) {
      draw(time);
      nextPreviewAt = time + 1 / 15;
    },
  };
}

async function exportFrameByFrame(originalFile) {
  const rate = Number($('rate').value);
  const canvas = document.createElement('canvas');
  canvas.width = v.videoWidth;
  canvas.height = v.videoHeight;
  let session;
  try {
    session = await DriftAudio.openFrameExport(originalFile, canvas, rate);
    if (!session) return false;
    v.pause();
    frameExportInProgress = true;
    const ctx = canvas.getContext('2d');
    let trackDriveFrame = createDriveTracker(1 / rate);
    const paceFrame = createFramePacer(rate);
    const timeline = createCameraTimeline($('cameraTimeline'), v.duration, autoZoomFollow, selectCoverFromTimeline);
    const renderer = createDriveFrameRenderer(timeline);
    let outputIndex = 0;
    const animate = async (duration, _fps, paint) => {
      const frames = Math.ceil(duration * rate / 1000);
      if (!frames) paint(0);
      for (let i = 0; i < frames; i++) {
        paint(i === frames - 1 && i > 0 ? duration : i * 1000 / rate);
        await session.addFrame(outputIndex++);
      }
    };

    state('フレーム単位で書き出し中…');
    const intro = createIntroCard(canvas, selectedCars);
    introOverlay = { card: intro.card, duration: 1000 };
    await appendIntro(canvas, intro, animate);
    const driveStart = outputIndex / rate;
    const frameCount = Math.max(1, Math.ceil(v.duration * rate - .000001));
    let index = 0, nextProgressAt = 0;
    let source = null;
    let sourceTime;
    const progress = $('progress');
    for await (const sample of session.frames(frameCount)) {
      if (index >= frameCount) break;
      await paceFrame();
      const time = index / rate;
      if (sample) {
        source = sample.canvas;
      }
      if (!source) throw new Error('No source video frame could be decoded');
      if (sample && sample.timestamp !== sourceTime) {
        trackDriveFrame(time, source);
        sourceTime = sample.timestamp;
      }
      const frame = renderer.prepare(time);
      renderer.paintRecording(ctx, frame, { source, copyPreview: true, introElapsed: time * 1000 });
      await session.addFrame(outputIndex++);
      index++;
      if (time >= nextProgressAt) {
        progress.textContent = `フレーム単位で書き出し中… ${Math.round(index / frameCount * 100)}% / ${index} コマ`;
        nextProgressAt = time + .2;
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    if (index !== frameCount) throw new Error('Input ended before all output frames were written');
    timeline.finish();
    trackDriveFrame = null;

    releaseIntroOverlay();
    await fadeTrailOut(canvas, rate, { source, animate, preview: false });
    releaseCanvas(source);
    await appendEndCard(canvas, animate);
    releaseAnalysisImages({ keepBackground: true });
    preparedMp4 = await session.finish();
    const sourceStart = session.sourceStart;
    await session.close();
    session = null;
    releaseCanvas(canvas);
    progress.textContent = await completeVideoExport(originalFile, driveStart, sourceStart);
    return true;
  } finally {
    frameExportInProgress = false;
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
    preparedMp4 = null;
    resetCameraTimeline();
    releaseAnalysisImages({ keepBackground: true });
    tracks = [];
  }
  await exportInRealTime(originalFile);
}

function openRealtimeRecorder(canvas, type, rate) {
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
  const progress = $('progress');
  const timeline = type ? createCameraTimeline($('cameraTimeline'), v.duration, autoZoomFollow, selectCoverFromTimeline) : null;
  const renderer = createDriveFrameRenderer(timeline);
  let lastExportSlot = -1;
  let animationFrame;
  let removeListeners = () => {};

  try {
    if (type) {
      const canvas = document.createElement('canvas');
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      const intro = createIntroCard(canvas, selectedCars);
      introOverlay = { card: intro.card, start: null, duration: 1000 };
      exporter = openRealtimeRecorder(canvas, type, rate);
      await appendIntro(canvas, intro);
    }

    state('等速解析とMP4準備中…');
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
          const time = metadata?.mediaTime ?? v.currentTime;
          const shouldTrack = time - lastSample >= interval * .85;
          if (shouldTrack) {
            trackDriveFrame(time, v);
            lastSample = time;
            if (time >= nextProgressAt) {
              progress.textContent = `等速解析中… ${Math.round(time / v.duration * 100)}% / ${tracks.reduce((count, track) => count + track.samples.length, 0)} 検出`;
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
    trackDriveFrame = null;
    timeline?.finish();

    let message = 'このブラウザではMP4を書き出せません。';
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
    $('progress').textContent = message;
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

function releaseAnalysisImages({ keepBackground = false } = {}) {
  dualZoom = null;
  cameraSchedule = null;
  for (const track of tracks) {
    track.motion = track.director = track.smoke = track.mask = track.workspace = null;
    track.chase.length = track.strobe.stamps.length = 0;
    for (const row of track.samples) {
      releaseSprite(row.sprite);
      row.sprite = null;
    }
  }
  smokeTextures?.forEach(releaseCanvas);
  smokeTextures = null;
  releaseCanvas(backgroundSurface);
  backgroundSurface = null;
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
      $('progress').textContent = `背景を生成中… ${i + 1}/${count}`;
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    return combineBackgroundFrames(frames);
  });
}
function drawCleanBackground(ctx,width,height){if(!backgroundFrame)return false;if(!backgroundSurface){backgroundSurface=document.createElement('canvas');backgroundSurface.width=backgroundFrame.W;backgroundSurface.height=backgroundFrame.H;let image=backgroundSurface.getContext('2d').createImageData(backgroundFrame.W,backgroundFrame.H);image.data.set(backgroundFrame.p);backgroundSurface.getContext('2d').putImageData(image,0,0)}ctx.drawImage(backgroundSurface,0,0,width,height);return true}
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
  const label = $('visualMode').selectedOptions[0]?.label;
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

function handTitle(ctx, width, y, whiteBackdrop = false) {
  const fontSize = Math.max(28, width * .034);
  ctx.save();
  ctx.translate(width / 2, y);
  ctx.rotate(-.028);
  ctx.textAlign = 'center';
  ctx.font = handTitleFont(fontSize);
  if (whiteBackdrop) {
    const radiusX = Math.max(width * .17, ctx.measureText('DRIFT ECHO').width * .76);
    ctx.save();
    ctx.translate(0, -fontSize * .34);
    ctx.scale(radiusX, fontSize * 1.45);
    const fade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    fade.addColorStop(0, '#fff');
    fade.addColorStop(.58, '#fff');
    fade.addColorStop(.78, 'rgba(255,255,255,.68)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fade;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  ctx.fillStyle = '#112f39';
  ctx.fillText('DRIFT ECHO', 0, 0);
  ctx.globalAlpha *= .16;
  ctx.fillText('DRIFT ECHO', 1.4, -.8);
  ctx.restore();
}
function createEndTrail(canvas) {
  const trail = document.createElement('canvas');
  trail.width = canvas.width;
  trail.height = canvas.height;
  const ctx = trail.getContext('2d');
  ctx.globalCompositeOperation = 'multiply';

  function skipMissing(cursor) {
    while (cursor.index < cursor.samples.length && !cursor.samples[cursor.index]?.sprite) {
      cursor.index += endTrailStride;
    }
  }
  const cursors = tracks.map(({ samples }) => ({ samples, index: 0 }));
  let firstTime = Infinity, lastTime = -Infinity;
  for (const cursor of cursors) {
    skipMissing(cursor);
    const { samples, index } = cursor;
    if (index >= samples.length) continue;
    firstTime = Math.min(firstTime, samples[index].t);
    for (let i = Math.floor((samples.length - 1) / endTrailStride) * endTrailStride; i >= index; i -= endTrailStride) {
      if (!samples[i].sprite) continue;
      lastTime = Math.max(lastTime, samples[i].t);
      break;
    }
  }

  return {
    canvas: trail,
    paint(progress) {
      if (!Number.isFinite(firstTime)) return;
      const time = progress >= 1 ? lastTime : firstTime + (lastTime - firstTime) * progress;
      // Merge the tracks by time and stamp each image into the same canvas once.
      for (;;) {
        let next = null;
        let nextTime = Infinity;
        for (const cursor of cursors) {
          const sample = cursor.samples[cursor.index];
          if (!sample || sample.t > time || sample.t >= nextTime) continue;
          next = cursor;
          nextTime = sample.t;
        }
        if (!next) return;
        const { sprite } = next.samples[next.index];
        ctx.globalAlpha = .15 + .24 * next.index / next.samples.length;
        ctx.drawImage(sprite.canvas, sprite.x - sprite.w / 2, sprite.y - sprite.h / 2, sprite.w, sprite.h);
        next.index += endTrailStride;
        skipMissing(next);
      }
    },
  };
}

async function appendEndCard(canvas, animate = animateFrames) {
  const { width, height } = canvas;
  const trail = createEndTrail(canvas);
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
      if (elapsed >= revealStart) trail.paint(Math.min(1, (elapsed - revealStart) / revealDuration));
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
        handTitle(ctx, width, height * .92, true);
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
$('analyze').onclick = async () => {
  if (!canSelectCar() || $('analyze').disabled) return;
  const fileInput = $('file');
  const originalFile = fileInput.files[0];
  if (!originalFile || !selectedCars[0]) return;

  $('saveStatus').textContent = '';
  resetCameraTimeline();
  preparedMp4 = null;
  resetCoverExport();
  releaseIntroOverlay();
  tracks = [];
  workspacePhase = 'exporting';
  ready();
  clearPendingVideoFrames();
  let finishedPhase = 'ready';
  try {
    state('動画を初期状態へ戻しています…');
    await videoSource.reset();
    state('動画から背景を生成中…');
    backgroundFrame = await buildBackground();
    await analyzeAndExport(originalFile);
    if (preparedMp4) finishedPhase = 'complete';
    if (preparedMp4) state('完了しました。');
  } catch (error) {
    console.error(error);
    preparedMp4 = null;
    resetCameraTimeline();
    finishedPhase = 'failed';
    state('書き出しに失敗しました。もう一度お試しください。');
    $('progress').textContent = '';
  } finally {
    releaseAnalysisImages();
    releaseIntroOverlay();
    roi = selectedCars[carSlot]?.box ?? null;
    if (v.currentTime > .02) {
      try {
        await videoSource.seek(Math.min(.01, v.duration / 2));
      } catch (error) {
        if (error.name !== 'AbortError') console.warn(error);
      }
    }
    workspacePhase = finishedPhase;
    const timeline = $('cameraTimeline');
    timeline.hidden = finishedPhase !== 'complete' || !timeline.querySelector('.cameraTimelineBar').firstElementChild;
    if (preparedMp4) {
      coverExport = { controller: new AbortController(), taggedVideo: null, skipCover: false };
      void coverPicker.open(preparedMp4, driveOutputStart + v.duration * .25, 1 / Number($('rate').value));
    }
    ready();
    draw();
  }
};
})();
