(()=>{const $=id=>document.getElementById(id),v=$('video'),ov=$('overlay'),o=ov.getContext('2d'),cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true}),pendingVideoFrames=new Set(),nativeVideoFrameCallback=v.requestVideoFrameCallback?.bind(v);if(nativeVideoFrameCallback)v.requestVideoFrameCallback=callback=>{let id=nativeVideoFrameCallback((...args)=>{pendingVideoFrames.delete(id);callback(...args)});pendingVideoFrames.add(id);return id};const clearPendingVideoFrames=()=>{pendingVideoFrames.forEach(id=>v.cancelVideoFrameCallback?.(id));pendingVideoFrames.clear()};let roi=null,color=null,front=null,rear=null,mode=null,data=[],objectURL=null,backgroundFrame=null,backgroundSurface=null,spriteMaskState=null,isAnalyzing=false,introSprite=null,introOverlay=null;
const state=t=>$('setupStatus').textContent=t; const norm=a=>Math.atan2(Math.sin(a),Math.cos(a));
function size(){let r=v.getBoundingClientRect(),box=$('box').getBoundingClientRect();ov.width=Math.round(r.width*devicePixelRatio);ov.height=Math.round(r.height*devicePixelRatio);ov.style.width=r.width+'px';ov.style.height=r.height+'px';ov.style.left=(r.left-box.left)+'px';ov.style.top=(r.top-box.top)+'px';ov.style.right='auto';ov.style.bottom='auto';o.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);draw()}
function pt(e){let r=ov.getBoundingClientRect();return{x:(e.clientX-r.left)/r.width*v.videoWidth,y:(e.clientY-r.top)/r.height*v.videoHeight}}
function screen(p){let r=ov.getBoundingClientRect();return{x:p.x/v.videoWidth*r.width,y:p.y/v.videoHeight*r.height}}
const chaseSamples = [];
let autoDirector = null;
let frameExportInProgress = false;

function isAutoSelected() {
  return $('visualMode').value === 'auto';
}

function isAutoZoomEnabled() {
  return isAutoSelected() || $('autoZoom').checked;
}

function zoomCropAt(time) {
  if (v.ended || !isAutoZoomEnabled()) return null;
  return autoDirector?.viewport(time, v.videoWidth, v.videoHeight) ?? null;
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
    forEachAutoTrailSprite(time, opacity, (sprite, alpha) => {
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprite.canvas, sprite.x - sprite.w / 2, sprite.y - sprite.h / 2, sprite.w, sprite.h);
    });
  } else {
    paintAfterimages(ctx, time, true, opacity);
  }
  ctx.restore();
}

function drawRecordedPreview(canvas) {
  o.save();
  o.setTransform(1, 0, 0, 1, 0, 0);
  o.clearRect(0, 0, ov.width, ov.height);
  o.drawImage(canvas, 0, 0, ov.width, ov.height);
  o.restore();
}

function forEachAutoTrailSprite(time, opacity, visitSprite) {
  if (!autoDirector) return false;
  const { distance: trailDistance, alpha, since, ink } = autoDirector.frame(time);
  const maxDistance = trailDistance * opacity;
  const spacing = autoDirector.carLength * .2;
  const index = sampleIndexAtOrBefore(data, time);
  if (alpha * opacity <= .015 || maxDistance <= spacing || index < 1) return false;

  const distanceNow = data[index].pathDistance;
  let lastDistance = 0;
  for (let i = index - 1; i >= 0; i--) {
    const { t, pathDistance, sprite } = data[i];
    const distance = distanceNow - pathDistance;
    // Bound the history even when the car has barely moved, and skip tracking gaps.
    if (t < since || time - t > 9 || data[i + 1].t - t > .18 || distance >= maxDistance) break;
    if (!sprite || distance - lastDistance < spacing) continue;
    lastDistance = distance;
    const fade = 1 - distance / maxDistance;
    const toned = .68 * (1 - ink) + .98 * (.44 + .56 * fade) * ink;
    if (visitSprite(sprite, toned * alpha * opacity * fade, distance)) return true;
  }
  return false;
}

function hasLongAutoTrail(time) {
  const minimum = autoDirector.carLength * .45;
  return forEachAutoTrailSprite(time, 1, (_sprite, alpha, distance) => distance >= minimum && alpha >= .08);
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
  forEachFollower(chaseSamples, time, count, delay, drawFollower);
}
function trailLimit(){return Math.hypot(front.x-rear.x,front.y-rear.y)*+$('trailLen').value*.5}
function sampleIndexAtOrBefore(samples, time) {
  let low = 0;
  let high = samples.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (samples[mid].t <= time) low = mid + 1;
    else high = mid;
  }
  return low - 1;
}

function nearestSampleIndex(samples, time) {
  const before = sampleIndexAtOrBefore(samples, time);
  if (before < 0) return 0;
  const after = samples[before + 1];
  return after && after.t - time < time - samples[before].t ? before + 1 : before;
}

const strobeInterval = .25;
const strobeTrack = { stamps: [], nextSlot: 1 };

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

function drawStrobe(time, drawStamp) {
  const carLength = Math.hypot(front.x - rear.x, front.y - rear.y);
  forEachStrobeStamp(strobeTrack.stamps, data, time, v.duration, {
    lifetime: strobeLifetime(),
    maxDistance: carLength * Number($('strobeLen').value),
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
  if (frameExportInProgress || !v.videoWidth) return;
  o.clearRect(0, 0, ov.width, ov.height);
  if (!data.length || !front || !rear) {
    if (roi && !isAnalyzing) {
      const a = screen(roi);
      const b = screen({ x: roi.x + roi.w, y: roi.y + roi.h });
      o.strokeStyle = '#b7ff3c';
      o.lineWidth = 2;
      o.setLineDash([7, 5]);
      o.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
      o.setLineDash([]);
    }
    return;
  }

  const time = typeof mediaTime === 'number' ? mediaTime : v.currentTime;
  const crop = zoomCropAt(time);
  if (isAutoSelected() || crop) {
    paintDriveFrame(o, time, { opacity, preview: true, crop });
    return;
  }
  const view = ov.getBoundingClientRect();
  const scaleX = view.width / v.videoWidth, scaleY = view.height / v.videoHeight;
  if (isStrobeSelected()) {
    drawStrobe(time, (sample, alpha) => ghost(sample, alpha * opacity, false, scaleX, scaleY));
    return;
  }
  if ($('visualMode').value === 'chase') {
    drawFollowers(time, sample => ghost(sample, .92, true, scaleX, scaleY));
    return;
  }
  const index = nearestSampleIndex(data, v.currentTime);
  const limit = trailLimit();
  const step = 6 - Number($('trailDensity').value);
  let covered = 0;
  let seen = 0;
  for (let i = index - 1; i >= 0; i--) {
    covered += Math.hypot(data[i + 1].x - data[i].x, data[i + 1].y - data[i].y);
    if (covered > limit) break;
    if (data[i].sprite && ++seen % step === 0) {
      ghost(data[i], .72 * (1 - covered / limit), false, scaleX, scaleY);
    }
  }
}
function ghost(row, alpha, last, scaleX, scaleY) {
  const { sprite } = row;
  o.save();
  if (sprite) {
    const width = sprite.w * scaleX, height = sprite.h * scaleY;
    o.globalAlpha = last ? .92 : alpha;
    o.drawImage(sprite.canvas, sprite.x * scaleX - width / 2, sprite.y * scaleY - height / 2, width, height);
  } else {
    const size = Math.max(10, Math.min(22, ov.clientWidth * .035));
    o.translate(row.x * scaleX, row.y * scaleY);
    o.rotate(row.heading);
    o.globalAlpha = last ? 1 : .2;
    o.strokeStyle = last ? '#fff' : '#ff5067';
    o.lineWidth = 2;
    o.strokeRect(-size, -size * .48, size * 2, size * .96);
  }
  o.restore();
}
function angleColor(a){let n=Math.min(1,Math.abs(a||0)/65);return `hsl(${190-n*185} 95% 60%)`}
let videoSelection;
function waitForMedia(events, ready, begin, signal) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      for (const event of events) v.removeEventListener(event, check);
      v.removeEventListener('error', failed);
      signal?.removeEventListener('abort', cancelled);
    };
    const stop = error => { cleanup(); reject(error); };
    const failed = () => stop(new Error(v.error?.message || 'Video could not be loaded'));
    const cancelled = () => stop(new DOMException('Video selection changed', 'AbortError'));
    const check = () => {
      if (ready()) { cleanup(); resolve(); }
    };
    const timer = setTimeout(() => stop(new Error('Video load or seek timed out')), 15000);
    if (signal?.aborted) { cancelled(); return; }
    for (const event of events) v.addEventListener(event, check);
    v.addEventListener('error', failed);
    signal?.addEventListener('abort', cancelled, { once: true });
    try {
      begin();
      if (v.error) failed();
      else check();
    } catch (error) { stop(error); }
  });
}

async function loadSelectedVideo(url, signal) {
  await waitForMedia(['loadedmetadata'], () => v.readyState >= 1, () => {
    v.src = url;
    v.load();
  }, signal);
  if (!v.videoWidth || !Number.isFinite(v.duration) || v.duration <= 0) {
    throw new Error('No usable video track');
  }
  await seekVideo(Math.min(.01, v.duration / 2), signal);
}

function seekVideo(time, signal = videoSelection?.signal) {
  const samePosition = Math.abs(v.currentTime - time) < .0001;
  return waitForMedia(['seeked', 'loadeddata', 'canplay'], () => !v.seeking && v.readyState >= 2, () => {
    if (!samePosition || v.readyState < 2) v.currentTime = time;
  }, signal);
}

$('file').onchange = async event => {
  const fileInput = event.target;
  const file = fileInput.files[0];
  if (!file || isAnalyzing) return;
  videoSelection?.abort();
  const selection = videoSelection = new AbortController();
  v.pause();
  v.onended = null;
  releaseAnalysisImages();
  data = [];
  roi = color = front = rear = null;
  manualBoxStart = selectedCarBox = selectedCarShape = null;
  mode = null;
  releaseSprite(introSprite);
  introSprite = null;
  preparedMp4 = null;
  resetFrameDiagnostics();
  $('box').classList.remove('calibrate');
  $('box').classList.remove('manual-box');
  $('boxBtn').hidden = true;
  $('saveStatus').textContent = $('progress').textContent = '';
  for (const id of ['analyze', 'webm', 'csv', 'png', 'boxBtn']) $(id).disabled = true;
  if (objectURL) URL.revokeObjectURL(objectURL);
  const url = objectURL = URL.createObjectURL(file);
  $('fileName').textContent = file.name + ' / ' + (file.size / 1048576).toFixed(1) + ' MB';
  $('empty').classList.add('hidden');
  v.classList.remove('hidden');
  state('動画を読み込み中…');
  try {
    await loadSelectedVideo(url, selection.signal);
    if (selection.signal.aborted) return;
    size();
    $('boxBtn').hidden = false;
    setMode('tap');
  } catch (error) {
    if (selection.signal.aborted) return;
    console.warn(error);
    v.removeAttribute('src');
    v.load();
    URL.revokeObjectURL(url);
    objectURL = null;
    fileInput.value = '';
    $('empty').classList.remove('hidden');
    v.classList.add('hidden');
    state('動画を読み込めませんでした。動画ファイルを選び直してください。');
  }
};
window.addEventListener('resize', size);
new ResizeObserver(size).observe(v);
v.addEventListener('timeupdate', () => {
  if (!isAnalyzing || !isAutoSelected()) draw();
});
let manualBoxStart = null;
let selectedCarBox = null;
let selectedCarShape = null;

function setMode(next) {
  mode = next;
  $('box').classList.toggle('calibrate', Boolean(next));
  $('box').classList.toggle('manual-box', next === 'box');
  $('boxBtn').disabled = !next || isAnalyzing;
  $('boxBtn').textContent = next === 'box' ? 'タップで指定' : '手動で囲む';
  if (next === 'tap') state('車体の中央を1回タップしてください。');
  if (next === 'box') state('ドラッグして車体全体を囲みます。');
  ready();
}

function ready() {
  $('analyze').disabled = isAnalyzing || mode !== 'tap' || !(roi && front && rear);
}

function grabSelectionFrame() {
  const scale = Math.min(1, 360 / Math.max(v.videoWidth, v.videoHeight));
  return grab(Math.max(1, Math.round(v.videoWidth * scale)));
}

function addSelectionComparison(reference, comparison, votes) {
  const { W, H, p } = reference;
  const changes = new Uint8Array(W * H);
  let changed = 0;
  let border = 0;
  let changedBorder = 0;
  const rim = Math.max(2, Math.round(Math.min(W, H) * .06));
  for (let y = 0, at = 0; y < H; y++) {
    for (let x = 0; x < W; x++, at++) {
      const k = at * 4;
      const diff = Math.abs(p[k] - comparison.p[k]) + Math.abs(p[k + 1] - comparison.p[k + 1])
        + Math.abs(p[k + 2] - comparison.p[k + 2]);
      const different = diff > 62;
      if (different) { changes[at] = 1; changed++; }
      if (x < rim || x >= W - rim || y < rim || y >= H - rim) {
        border++;
        if (different) changedBorder++;
      }
    }
  }
  // Broad movement at the frame edges is often a camera move or a cut.
  if (changed > W * H * .26 && changedBorder > border * .52) return false;
  for (let i = 0; i < votes.length; i++) votes[i] += changes[i];
  return true;
}

function selectConnectedCar(frame, votes, comparisons, tap) {
  if (!comparisons) return null;
  const { W, H, scale } = frame;
  const majority = Math.min(2, comparisons);
  const dilated = new Uint8Array(votes.length);
  const mask = new Uint8Array(votes.length);
  // Close narrow gaps in the silhouette without merging distant motion.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (votes[i] < majority) continue;
    dilated[i] = 1;
    if (x) dilated[i - 1] = 1;
    if (x + 1 < W) dilated[i + 1] = 1;
    if (y) dilated[i - W] = 1;
    if (y + 1 < H) dilated[i + W] = 1;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (dilated[i] && (!x || dilated[i - 1]) && (x + 1 === W || dilated[i + 1])
      && (!y || dilated[i - W]) && (y + 1 === H || dilated[i + W])) mask[i] = 1;
  }

  const tapX = Math.max(0, Math.min(W - 1, Math.round(tap.x * scale)));
  const tapY = Math.max(0, Math.min(H - 1, Math.round(tap.y * scale)));
  const tolerance = Math.max(2, Math.round(Math.min(W, H) * .04));
  let nearest = -1;
  let minDistance = tolerance * tolerance + 1;
  for (let y = Math.max(0, tapY - tolerance); y <= Math.min(H - 1, tapY + tolerance); y++) {
    for (let x = Math.max(0, tapX - tolerance); x <= Math.min(W - 1, tapX + tolerance); x++) {
      const d = (x - tapX) ** 2 + (y - tapY) ** 2;
      if (mask[y * W + x] && d < minDistance) {
        nearest = y * W + x;
        minDistance = d;
      }
    }
  }
  if (nearest < 0) return null;

  const pixels = new Int32Array(mask.length);
  let count = 1;
  pixels[0] = nearest;
  mask[nearest] = 0;
  let left = W, top = H, right = 0, bottom = 0;
  let sumX = 0, sumY = 0, xx = 0, xy = 0, yy = 0;
  for (let n = 0; n < count; n++) {
    const i = pixels[n];
    const x = i % W;
    const y = Math.floor(i / W);
    left = Math.min(left, x);
    right = Math.max(right, x + 1);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y + 1);
    sumX += x; sumY += y; xx += x * x; xy += x * y; yy += y * y;
    for (let row = Math.max(0, y - 1); row <= Math.min(H - 1, y + 1); row++) {
      for (let col = Math.max(0, x - 1); col <= Math.min(W - 1, x + 1); col++) {
        const neighbor = row * W + col;
        if (mask[neighbor]) {
          mask[neighbor] = 0;
          pixels[count++] = neighbor;
        }
      }
    }
  }
  const w = right - left;
  const h = bottom - top;
  if (w < 5 || h < 5 || count < 24 || count > mask.length * .76 || count < w * h * .22) return null;

  const heading = .5 * Math.atan2(2 * (xy - sumX * sumY / count), xx - yy - (sumX ** 2 - sumY ** 2) / count);
  const c = Math.cos(heading), s = Math.sin(heading);
  let alongMin = Infinity, acrossMin = Infinity, alongMax = -Infinity, acrossMax = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = pixels[i] % W, y = Math.floor(pixels[i] / W);
    const along = c * x + s * y, across = -s * x + c * y;
    alongMin = Math.min(alongMin, along); alongMax = Math.max(alongMax, along);
    acrossMin = Math.min(acrossMin, across); acrossMax = Math.max(acrossMax, across);
  }
  return {
    pixels: pixels.subarray(0, count), left, top, w, h, heading,
    length: (alongMax - alongMin + 1) / scale,
    breadth: (acrossMax - acrossMin + 1) / scale,
  };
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
  selectedCarBox = { ...box };
  selectedCarShape = { length, breadth: shape?.breadth ?? Math.min(box.w, box.h, length * .72) };
  roi = { ...box };
  const x = box.x + box.w / 2, y = box.y + box.h / 2;
  const dx = Math.cos(heading) * length / 2, dy = Math.sin(heading) * length / 2;
  front = { x: x + dx, y: y + dy };
  rear = { x: x - dx, y: y - dy };
  releaseSprite(introSprite);
  introSprite = sprite;
  spriteMaskState = null;
  setMode('tap');
  state('車体を認識しました。必要なら囲み直せます。');
  draw();
}

function selectionSearchStages(time, duration) {
  const lastFrame = Math.max(0, duration - .001);
  const seen = new Set();
  return [
    [.15, .32, .58, .88, 1.25, 1.8, -.25, -.65],
    [2.4, 3.2, 4.2, 5.4, 6.7, 8, -1.3, -2.4, -3.6, -5, -6.5, -8],
  ].map(offsets => {
    const times = [];
    for (const offset of offsets) {
      const target = Math.max(0, Math.min(lastFrame, time + offset));
      if (seen.has(target) || Math.abs(target - time) < .04) continue;
      seen.add(target);
      times.push(target);
    }
    return times;
  });
}

async function detectCarAt(tap) {
  const signal = videoSelection?.signal;
  const time = v.currentTime;
  setMode(null);
  selectedCarBox = selectedCarShape = roi = front = rear = null;
  data = [];
  state('前後のフレームから車体の輪郭を探しています…');
  draw();
  try {
    const reference = grabSelectionFrame();
    const votes = new Uint8Array(reference.W * reference.H);
    let compared = 0;
    let car = null;
    const stages = selectionSearchStages(time, v.duration);
    for (const [stage, times] of stages.entries()) {
      if (!times.length) continue;
      if (stage > 0) state('探索範囲を広げて車体の輪郭を探しています…');
      for (const target of times) {
        await seekVideo(target, signal);
        if (addSelectionComparison(reference, grabSelectionFrame(), votes)) compared++;
      }
      car = selectConnectedCar(reference, votes, compared, tap);
      if (car) break;
    }
    await seekVideo(time, signal);
    if (signal?.aborted) return;
    if (!car) {
      setMode('tap');
      state('輪郭を見つけられませんでした。車体をタップし直すか、手動で囲んでください。');
      return;
    }
    const s = reference.scale;
    const padX = Math.max(2, car.w * .09), padY = Math.max(2, car.h * .09);
    const x = Math.max(0, (car.left - padX) / s);
    const y = Math.max(0, (car.top - padY) / s);
    const w = Math.min(v.videoWidth, (car.left + car.w + padX) / s) - x;
    const h = Math.min(v.videoHeight, (car.top + car.h + padY) / s) - y;
    confirmCar({ x, y, w, h }, car.heading, car.length, { length: car.length, breadth: car.breadth },
      captureSelectionSprite(reference, car));
  } catch (error) {
    if (signal?.aborted) return;
    console.warn(error);
    setMode('tap');
    state('前後の画像を読み込めませんでした。車体をタップし直すか、手動で囲んでください。');
  }
}

$('boxBtn').onclick = () => {
  manualBoxStart = null;
  data = [];
  roi = selectedCarBox && { ...selectedCarBox };
  setMode(mode === 'box' ? 'tap' : 'box');
  draw();
};
ov.onpointerdown = event => {
  if (isAnalyzing || !event.isPrimary) return;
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
    roi = selectedCarBox && { ...selectedCarBox };
    draw();
    return;
  }
  try {
    const frame = grab();
    const center = { x: roi.x + roi.w / 2, y: roi.y + roi.h / 2 };
    spriteMaskState = null;
    const sprite = captureSprite(frame, center);
    const detected = fitCarRectangle(sprite, spriteMaskState);
    const rectangle = detected?.usable ? detected : null;
    const heading = rectangle?.heading ?? bodyAngle(frame, center, roi.w >= roi.h ? 0 : Math.PI / 2);
    confirmCar(roi, heading, rectangle?.length ?? Math.max(roi.w, roi.h) * .88, rectangle, sprite);
  } catch (error) {
    console.warn(error);
    roi = selectedCarBox && { ...selectedCarBox };
    draw();
    state('このフレームを読み取れませんでした。囲み直してください。');
  } finally {
    spriteMaskState = spriteWorkspace = null;
  }
};
ov.onpointercancel = () => {
  manualBoxStart = null;
  roi = selectedCarBox && { ...selectedCarBox };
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
function motionCar(last,now,expect){if(!last)return null;let s=now.scale,rr={x:expect.x*s,y:expect.y*s,w:roi.w*s,h:roi.h*s},rad=Math.max(rr.w,rr.h)*2.6,sx=Math.max(1,Math.floor(rr.x-rad)),ex=Math.min(now.W-1,Math.ceil(rr.x+rad)),sy=Math.max(1,Math.floor(rr.y-rad)),ey=Math.min(now.H-1,Math.ceil(rr.y+rad)),sum=0,mx=0,my=0,n=0;for(let y=sy;y<ey;y+=2)for(let x=sx;x<ex;x+=2){let k=(y*now.W+x)*4,d=Math.abs(now.p[k]-last.p[k])+Math.abs(now.p[k+1]-last.p[k+1])+Math.abs(now.p[k+2]-last.p[k+2]);if(d>74){let near=Math.hypot(x-rr.x,y-rr.y),w=d*Math.max(.08,1-near/rad);sum+=w;mx+=x*w;my+=y*w;n++}}if(n<9||!sum)return null;return{x:mx/sum/s,y:my/sum/s,n}}
function bodyAngle(frame,pos,fallback){let s=frame.scale,cx0=pos.x*s,cy0=pos.y*s,rx=roi.w*s*.72,ry=roi.h*s*.72,outerX=rx*1.45,outerY=ry*1.45,bg=[0,0,0],bn=0;for(let y=Math.max(0,Math.floor(cy0-outerY));y<Math.min(frame.H,Math.ceil(cy0+outerY));y+=4)for(let x=Math.max(0,Math.floor(cx0-outerX));x<Math.min(frame.W,Math.ceil(cx0+outerX));x+=4){if(Math.abs(x-cx0)<rx&&Math.abs(y-cy0)<ry)continue;let k=(y*frame.W+x)*4;bg[0]+=frame.p[k];bg[1]+=frame.p[k+1];bg[2]+=frame.p[k+2];bn++}if(!bn)return fallback;bg=bg.map(x=>x/bn);let pts=[];for(let y=Math.max(0,Math.floor(cy0-ry));y<Math.min(frame.H,Math.ceil(cy0+ry));y+=2)for(let x=Math.max(0,Math.floor(cx0-rx));x<Math.min(frame.W,Math.ceil(cx0+rx));x+=2){let k=(y*frame.W+x)*4,fromFloor=Math.hypot(frame.p[k]-bg[0],frame.p[k+1]-bg[1],frame.p[k+2]-bg[2]),fromColor=color?Math.hypot(frame.p[k]-color[0],frame.p[k+1]-color[1],frame.p[k+2]-color[2]):999;if(fromFloor>48||fromColor<+$('tol').value)pts.push([x,y])}if(pts.length<12)return fallback;let mx=0,my=0;pts.forEach(p=>{mx+=p[0];my+=p[1]});mx/=pts.length;my/=pts.length;let xx=0,xy=0,yy=0;pts.forEach(p=>{let x=p[0]-mx,y=p[1]-my;xx+=x*x;xy+=x*y;yy+=y*y});return .5*Math.atan2(2*xy,xx-yy)}
function fitCarRectangle(sprite, mask, expectedLength) {
  if (!sprite || !mask) return null;
  const { w, h, p, count, sumX, sumY, xx, xy, yy } = mask;
  if (count < 16) return null;
  const area = w * h;
  const a = xx - sumX ** 2 / count, b = yy - sumY ** 2 / count;
  const c = 2 * (xy - sumX * sumY / count);
  const elongated = Math.hypot(a - b, c) >= (a + b) * .23;

  const heading = .5 * Math.atan2(c, a - b);
  const cos = Math.cos(heading), sin = Math.sin(heading);
  let alongMin = Infinity, alongMax = -Infinity, acrossMin = Infinity, acrossMax = -Infinity;
  for (let i = 0; i < area; i++) {
    if (p[i] !== 1) continue;
    const x = i % w, y = Math.floor(i / w);
    const along = cos * x + sin * y, across = -sin * x + cos * y;
    alongMin = Math.min(alongMin, along);
    alongMax = Math.max(alongMax, along);
    acrossMin = Math.min(acrossMin, across);
    acrossMax = Math.max(acrossMax, across);
  }
  const scale = sprite.w / w;
  const length = (alongMax - alongMin + 1) * scale;
  const breadth = (acrossMax - acrossMin + 1) * scale;
  const expectedSize = !expectedLength || (length >= .5 * expectedLength && length <= 1.65 * expectedLength);
  const carShape = elongated && length >= 1.18 * breadth;

  const along = (alongMin + alongMax) / 2, across = (acrossMin + acrossMax) / 2;
  return {
    x: sprite.x - sprite.w / 2 + (along * cos - across * sin + .5) * scale,
    y: sprite.y - sprite.h / 2 + (along * sin + across * cos + .5) * scale,
    heading, length, breadth, usable: carShape && expectedSize,
    apparentLength: carShape && length >= .3 * expectedLength && length <= 1.65 * expectedLength ? length : undefined,
  };
}

function followCarRectangle(rectangle, lastFront, time) {
  const elapsed = Math.max(0, time - lastFront.t);
  const rotation = Math.max(-.60, Math.min(.60, lastFront.turnRate * Math.min(elapsed, .10)));
  const prediction = norm(lastFront.heading + rotation);
  if (!rectangle) return { heading: prediction, reliable: false };

  // Project the previous front through the turn, then choose the nearest end of this rectangle.
  const offset = .5 * norm(2 * (rectangle.heading - prediction));
  if (Math.abs(offset) > Math.min(.62, .17 + 6 * elapsed)) {
    return { heading: prediction, reliable: false };
  }

  const heading = norm(prediction + offset);
  const rate = elapsed > 0 && elapsed <= .18 ? norm(heading - lastFront.heading) / elapsed : 0;
  const turnRate = .55 * lastFront.turnRate + .45 * Math.max(-8, Math.min(8, rate));
  return { heading, turnRate, reliable: true };
}

function headingAlongTravel(axis, travel, fallbackHeading) {
  const projection = Math.cos(axis - travel);
  const side = Math.abs(projection) < 1e-9 ? Math.cos(axis - fallbackHeading) : projection;
  return norm(axis + (side < 0 ? Math.PI : 0));
}

function measureTravel(samples, time, center, carLength) {
  if (!samples.length) return undefined;

  function movement(end, endTime, span) {
    const index = Math.max(0, sampleIndexAtOrBefore(samples, endTime - span));
    const start = samples[index];
    const elapsed = endTime - start.t;
    if (elapsed < .04 || elapsed > .18) return null;
    const dx = end.x - start.x, dy = end.y - start.y;
    return { start, elapsed, distance: Math.hypot(dx, dy), heading: Math.atan2(dy, dx) };
  }

  // Use the short segment to distinguish current movement from stale motion before a stop.
  const recent = movement(center, time, .048);
  if (!recent || recent.distance < Math.max(.55, carLength * .008)) return undefined;

  let chosen = movement(center, time, .09) ?? recent;
  const clearMovement = Math.max(2.5, carLength * .055);
  if (recent.distance >= clearMovement) {
    const earlier = movement(recent.start, recent.start.t, .048);
    if (earlier && earlier.distance >= clearMovement &&
        Math.abs(norm(recent.heading - earlier.heading)) >= .16) {
      chosen = recent;
    }
  } else {
    const longer = movement(center, time, .14);
    if (longer && Math.cos(longer.heading - recent.heading) > 0) chosen = longer;
  }

  if (chosen.distance < Math.max(1.5, carLength * .2 * chosen.elapsed)) return undefined;
  return chosen.heading;
}

function spriteFootprint(heading) {
  if (!selectedCarShape || !Number.isFinite(heading)) return roi;
  const { length, breadth } = selectedCarShape;
  const x = Math.abs(Math.cos(heading));
  const y = Math.abs(Math.sin(heading));
  return { w: length * x + breadth * y, h: length * y + breadth * x };
}
let spriteWorkspace = null;
const spriteOpacity = [0, 235, 165, 205, 235];

function captureSprite(frame, pos, time) {
  const scale = frame.scale;
  const footprint = spriteFootprint(pos.heading);
  const w = Math.max(12, Math.round(footprint.w * scale * 1.25));
  const h = Math.max(12, Math.round(footprint.h * scale * 1.25));
  const left = Math.round(pos.x * scale - w / 2);
  const top = Math.round(pos.y * scale - h / 2);
  const pixels = frame.p;
  const background = [0, 0, 0];
  let backgroundCount = 0;
  for (let y = top - h * .3; y < top + h * 1.3; y += 4) {
    for (let x = left - w * .3; x < left + w * 1.3; x += 4) {
      if (x >= left && x < left + w && y >= top && y < top + h) continue;
      if (x < 0 || y < 0 || x >= frame.W || y >= frame.H) continue;
      const k = (Math.floor(y) * frame.W + Math.floor(x)) * 4;
      background[0] += pixels[k];
      background[1] += pixels[k + 1];
      background[2] += pixels[k + 2];
      backgroundCount++;
    }
  }
  if (!backgroundCount) return null;
  const [bgR, bgG, bgB] = background.map(sum => sum / backgroundCount);

  const area = w * h;
  const previousMask = spriteMaskState;
  const prior = previousMask?.w === w && previousMask?.h === h ? previousMask.p : null;
  if (!spriteWorkspace || spriteWorkspace.raw.length < area) {
    const capacity = Math.max(area, Math.ceil((spriteWorkspace?.raw.length ?? 0) * 1.5));
    spriteWorkspace = {
      raw: new Uint8Array(capacity),
      mask: new Uint8Array(capacity),
      keepA: new Uint8Array(capacity),
      keepB: new Uint8Array(capacity),
      stack: new Int32Array(capacity),
      image: null,
    };
  }
  const { raw, mask, keepA, keepB, stack } = spriteWorkspace;
  raw.fill(0, 0, area);
  mask.fill(0, 0, area);

  const reference = backgroundFrame?.W === frame.W && backgroundFrame?.H === frame.H ? backgroundFrame.p : null;
  const noise = backgroundFrame?.noise;
  const scaleX = previousMask?.w / w, scaleY = previousMask?.h / h;
  const elapsed = time - previousMask?.time;
  const canRecover = reference && elapsed > 0 && elapsed <= .18 &&
    scaleX >= .8 && scaleX <= 1.2 && scaleY >= .8 && scaleY <= 1.2;
  const cropX = left + w / 2, cropY = top + h / 2;
  let shiftX = 0, shiftY = 0;
  let velocityX = null, velocityY = null;
  if (canRecover) {
    const dx = cropX - previousMask.x, dy = cropY - previousMask.y;
    const vx = previousMask.vx ?? dx / elapsed;
    const vy = previousMask.vy ?? dy / elapsed;
    // Account for small jumps of the crop around the moving car before comparing masks.
    const limit = Math.min(w, h) * .25;
    const residualX = Math.max(-limit, Math.min(limit, dx - vx * elapsed));
    const residualY = Math.max(-limit, Math.min(limit, dy - vy * elapsed));
    shiftX = Math.round(residualX * scaleX);
    shiftY = Math.round(residualY * scaleY);
    const follow = (1 - Math.exp(-elapsed / .12)) / elapsed;
    velocityX = vx + residualX * follow;
    velocityY = vy + residualY * follow;
  }
  const alignedPrior = shiftX === 0 && shiftY === 0 ? prior : null;
  const maskMargin = Math.max(1, Math.round(Math.min(w, h) * .06));
  const colorThresholdSquared = (Number($('tol').value) * .58) ** 2;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const sx = left + x, sy = top + y;
      if (sx < 0 || sy < 0 || sx >= frame.W || sy >= frame.H) continue;
      const k = (sy * frame.W + sx) * 4;
      const at = y * w + x;
      const r = pixels[k], g = pixels[k + 1], b = pixels[k + 2];
      const dr = r - (reference ? reference[k] : bgR);
      const dg = g - (reference ? reference[k + 1] : bgG);
      const db = b - (reference ? reference[k + 2] : bgB);
      const distanceSquared = dr * dr + dg * dg + db * db;
      const threshold = reference ? Math.max(38, 30 + (noise?.[k / 4] || 0) * 3) : 58;
      const thresholdSquared = threshold * threshold;
      if (distanceSquared > thresholdSquared || (prior?.[at] === 1 && distanceSquared > thresholdSquared * .52 ** 2)) {
        raw[at] = 1;
      } else if (color && (r - color[0]) ** 2 + (g - color[1]) ** 2 + (b - color[2]) ** 2 < colorThresholdSquared) {
        raw[at] = 1;
      }
    }
  }
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const at = y * w + x;
      if (!raw[at]) continue;
      let neighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) neighbors += raw[at + dy * w + dx];
      }
      if (neighbors >= 4) mask[at] = 1;
    }
  }

  const centerY = Math.floor(h / 2), centerX = Math.floor(w / 2);
  let seed = centerY * w + centerX;
  if (!mask[seed]) {
    seed = -1;
    for (let radius = 1; radius < Math.min(w, h) / 2 && seed < 0; radius++) {
      for (let y = Math.max(0, centerY - radius); y <= Math.min(h - 1, centerY + radius) && seed < 0; y++) {
        for (let x = Math.max(0, centerX - radius); x <= Math.min(w - 1, centerX + radius); x++) {
          if (mask[y * w + x]) {
            seed = y * w + x;
            break;
          }
        }
      }
    }
  }
  if (seed < 0) {
    spriteMaskState = null;
    return null;
  }

  // Keep the previous frame's mask readable while building the current one.
  const keep = spriteMaskState?.p === keepA ? keepB : keepA;
  keep.fill(0, 0, area);
  let stackSize = 1;
  stack[0] = seed;
  keep[seed] = 1;
  let count = 0, sumX = 0, sumY = 0, xx = 0, xy = 0, yy = 0;
  while (stackSize) {
    const at = stack[--stackSize];
    const x = at % w, y = Math.floor(at / w);
    // Measure the connected car while visiting it. Recovered fragments are added later.
    count++;
    sumX += x;
    sumY += y;
    xx += x * x;
    xy += x * y;
    yy += y * y;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        const neighbor = ny * w + nx;
        if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && mask[neighbor] && !keep[neighbor]) {
          keep[neighbor] = 1;
          stack[stackSize++] = neighbor;
        }
      }
    }
  }
  spriteMaskState = {
    w, h, p: keep, time, x: cropX, y: cropY, vx: velocityX, vy: velocityY,
    count, sumX, sumY, xx, xy, yy,
  };

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  let image = spriteWorkspace.image;
  if (image?.width === w && image.height === h) {
    image.data.fill(0);
  } else {
    image = spriteWorkspace.image = ctx.createImageData(w, h);
  }
  for (let y = 0; y < h; y++) {
    const sy = top + y;
    const row = y * w;
    const pixelRow = (sy * frame.W + left) * 4;
    const previousY = Math.floor((y + .5) * scaleY) + shiftY;
    const recoverRow = canRecover && previousY >= 0 && previousY < previousMask.h;
    for (let x = 0; x < w; x++) {
      const at = row + x;
      let strength = keep[at];
      const k = pixelRow + x * 4;
      if (!strength) {
        if (!recoverRow || (!mask[at] && alignedPrior && alignedPrior[at] < 2)) continue;
        const previousX = Math.floor((x + .5) * scaleX) + shiftX;
        const { w: stride, h: rows, p } = previousMask;
        if (previousX < 0 || previousX >= stride) continue;
        const previousAt = previousY * stride + previousX;
        const previousStrength = p[previousAt];
        const sx = left + x;
        if (!mask[at] && (previousStrength < 2 || sx < 0 || sy < 0 || sx >= frame.W || sy >= frame.H)) continue;
        const supported = previousStrength ||
          (previousX >= maskMargin && p[previousAt - maskMargin]) ||
          (previousX + maskMargin < stride && p[previousAt + maskMargin]) ||
          (previousY >= maskMargin && p[previousAt - stride * maskMargin]) ||
          (previousY + maskMargin < rows && p[previousAt + stride * maskMargin]);
        if (!supported) continue;

        // Copy a visible fragment only if it differs from the stationary background.
        const dr = pixels[k] - reference[k], dg = pixels[k + 1] - reference[k + 1];
        const db = pixels[k + 2] - reference[k + 2];
        // Hold an existing fragment through weak contrast, but drop matching background immediately.
        const threshold = Math.max(38, 30 + (noise?.[k / 4] || 0) * 3) * (previousStrength >= 2 ? .8 : 1);
        if (dr * dr + dg * dg + db * db <= threshold * threshold) continue;
        // Keep opacity stable across a split, and fade in pixels first seen at its edges.
        strength = keep[at] = previousStrength === 0 ? 2 : previousStrength === 2 ? 3 : 4;
      }
      image.data[at * 4] = pixels[k];
      image.data[at * 4 + 1] = pixels[k + 1];
      image.data[at * 4 + 2] = pixels[k + 2];
      image.data[at * 4 + 3] = spriteOpacity[strength];
    }
  }
  ctx.putImageData(image, 0, 0);
  return { canvas, x: pos.x, y: pos.y, w: w / scale, h: h / scale };
}
function waitFrame(){return new Promise(r=>v.requestVideoFrameCallback?r(v.requestVideoFrameCallback(()=>r())):setTimeout(r,10))}
$('analyze').onclick=async()=>{let rate=+$('rate').value,dt=1/rate,total=Math.ceil(v.duration*rate),prev=null,lastFrame=null,origin={...roi},head0=Math.atan2(front.y-(roi.y+roi.h/2),front.x-(roi.x+roi.w/2));data=[];$('analyze').disabled=true;v.pause();for(let i=0;i<total;i++){v.currentTime=Math.min(v.duration-.001,i*dt);await new Promise(r=>v.onseeked=r);let frame=grab(),guess=prev?{x:prev.x+(prev.vx||0)*dt,y:prev.y+(prev.vy||0)*dt}:{x:origin.x+origin.w/2,y:origin.y+origin.h/2},c=motionCar(lastFrame,frame,guess);if(c){let raw=bodyAngle(frame,c,prev?.heading??head0),cands=[raw,raw+Math.PI],heading=cands.reduce((a,b)=>Math.abs(norm(b-(prev?.heading??head0)))<Math.abs(norm(a-(prev?.heading??head0)))?b:a),speed=0,travel=prev?.travel??heading,vx=0,vy=0;if(prev){vx=(c.x-prev.x)/dt;vy=(c.y-prev.y)/dt;speed=Math.hypot(vx,vy);if(speed>1.2)travel=Math.atan2(vy,vx)}let delta=prev?norm(heading-travel):0;if(delta>Math.PI/2)delta-=Math.PI;if(delta<-Math.PI/2)delta+=Math.PI;let row={t:i*dt,x:c.x,y:c.y,heading,travel,speed,drift:delta*180/Math.PI,quality:c.n,vx,vy};row.sprite=captureSprite(frame,c);data.push(row);roi={x:c.x-roi.w/2,y:c.y-roi.h/2,w:roi.w,h:roi.h};prev=row}lastFrame=frame;if(i%Math.max(3,Math.round(rate/3))===0){$('progress').textContent=`解析中… ${Math.round((i+1)/total*100)}% / ${data.length} フレーム`;draw();await new Promise(r=>setTimeout(r,0))}}$('progress').textContent=`完了：${data.length}/${total} フレームを追跡（差分方式・${rate} fps）`;$('analyze').disabled=false;$('csv').disabled=$('png').disabled=$('webm').disabled=!data.length;render();draw()};
function render(){}
function scaleKmh(pxPerSecond){if(!front||!rear)return 0;let pxPerMm=Math.hypot(front.x-rear.x,front.y-rear.y)/+$('carLen').value;return pxPerSecond/pxPerMm*28*.0036}
$('csv').onclick=()=>{let s='time_s,x_px,y_px,heading_deg,travel_deg,drift_deg,speed_px_s,scale_speed_kmh,quality\n'+data.map(d=>[d.t,d.x,d.y,d.heading*180/Math.PI,d.travel*180/Math.PI,d.drift,d.speed,scaleKmh(d.speed),d.quality].map(n=>Number(n).toFixed(3)).join(',')).join('\n');download(new Blob([s],{type:'text/csv'}),'drift-dna.csv')};function download(b,n){if(b instanceof Promise){b.then(x=>download(x,n));return}let a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=n;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
async function saveVideo(blob, name) {
  const file = new File([blob], name, { type: 'video/mp4' });
  const share = { files: [file], title: 'DRIFT ECHO' };
  if (navigator.share && navigator.canShare?.(share)) {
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
function paintAfterimages(ctx,time,fadeTail=true,opacity=1,extent=1){if(isStrobeSelected()){drawStrobe(time,(sample,alpha)=>{const sprite=sample.sprite;ctx.save();ctx.globalAlpha=alpha*opacity;ctx.drawImage(sprite.canvas,sprite.x-sprite.w/2,sprite.y-sprite.h/2,sprite.w,sprite.h);ctx.restore()});return}let endFade=opacity;if($('visualMode').value==='chase'){drawFollowers(time,({sprite})=>{ctx.save();ctx.globalAlpha=.92*endFade;ctx.drawImage(sprite.canvas,sprite.x-sprite.w/2,sprite.y-sprite.h/2,sprite.w,sprite.h);ctx.restore()});return}let idx=nearestSampleIndex(data,time);let limit=trailLimit()*extent;if(limit<=0)return;let covered=0,seen=0,step=6-+$('trailDensity').value;for(let i=idx-1;i>=0;i--){covered+=Math.hypot(data[i+1].x-data[i].x,data[i+1].y-data[i].y);if(covered>limit)break;let d=data[i];if(!d.sprite||++seen%step)continue;ctx.save();ctx.globalAlpha=.72*(1-covered/limit)*endFade;ctx.drawImage(d.sprite.canvas,d.sprite.x-d.sprite.w/2,d.sprite.y-d.sprite.h/2,d.sprite.w,d.sprite.h);ctx.restore()}}
function paintIntroOverlay(ctx, elapsed) {
  if (!introOverlay) return;
  const alpha = Math.max(0, 1 - (elapsed ?? (performance.now() - introOverlay.start)) / introOverlay.duration);
  if (!alpha) {
    releaseCanvas(introOverlay.card);
    introOverlay = null;
    return;
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(introOverlay.card, 0, 0);
  ctx.restore();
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
  $('autoZoomOption').hidden = mode === 'auto';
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
$('png').onclick=()=>{let c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;let z=c.getContext('2d');z.drawImage(v,0,0);paintAfterimages(z,v.currentTime,false);download(new Promise(r=>c.toBlob(r,'image/png')),'drift-afterimage.png')};
$('webm').onclick=async()=>{let mp4Types=['video/mp4;codecs=avc1.42E01E','video/mp4'],type=mp4Types.find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t));if(!type){state('このブラウザはMP4書き出しに未対応です。Safariまたは最新版Chromeで開いてください。');return}let rate=+$('rate').value,c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;let z=c.getContext('2d'),stream=c.captureStream(rate),rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:16000000}),chunks=[],oldRate=v.playbackRate;rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);let done=new Promise(r=>rec.onstop=r),frame=(_,meta)=>{z.drawImage(v,0,0);paintAfterimages(z,meta?.mediaTime??v.currentTime);if(!v.paused&&!v.ended)v.requestVideoFrameCallback? v.requestVideoFrameCallback(frame):requestAnimationFrame(frame)};rec.start();$('webm').disabled=true;state(`${rate}fps・等速MP4を書き出し中…`);v.currentTime=0;v.playbackRate=1;await new Promise(r=>v.onseeked=r);v.onended=()=>{z.drawImage(v,0,0);paintAfterimages(z,v.duration);rec.stop()};await v.play();if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(frame);else frame();await done;v.playbackRate=oldRate;download(new Blob(chunks,{type}),'drift-afterimage.mp4');$('webm').disabled=false;state('残像MP4を保存しました。')};
let preparedMp4 = null;
let frameCheckRange = null;
let repeatCheck = null;

function resetFrameDiagnostics() {
  repeatCheck?.abort();
  repeatCheck = frameCheckRange = null;
  $('frameMetrics').textContent = $('repeatMetrics').textContent = '';
  $('checkRepeatedFrames').hidden = true;
}

$('checkRepeatedFrames').onclick = async event => {
  if (!preparedMp4 || !frameCheckRange) return;
  const button = event.currentTarget;
  const status = $('repeatMetrics');
  const check = repeatCheck = new AbortController();
  const { start, end } = frameCheckRange;
  button.disabled = true;
  status.textContent = '保存動画を確認中…';
  try {
    const result = await DriftAudio.measureRepeatedFrames(preparedMp4, start, end, check.signal);
    if (!check.signal.aborted) {
      status.textContent = result.compared
        ? `連続して同じ縮小画像 ${result.repeated} / ${result.compared} 組（停止シーンも含む）`
        : '比較できる連続フレームがありません。';
    }
  } catch (error) {
    if (!check.signal.aborted) {
      console.warn(error);
      status.textContent = 'この端末では保存動画のコマを比較できませんでした。';
    }
  } finally {
    if (repeatCheck === check) {
      repeatCheck = null;
      button.disabled = false;
    }
  }
};

$('webm').onclick = async () => {
  const video = preparedMp4;
  if (!video || $('webm').disabled) return;
  const status = $('saveStatus');
  $('webm').disabled = true;
  status.textContent = '';
  try {
    const result = await saveVideo(video, 'drift-afterimage.mp4');
    if (preparedMp4 !== video) return;
    status.textContent = {
      shared: '保存先への受け渡しが完了しました。',
      downloaded: 'ダウンロードを開始しました。',
      cancelled: '保存をキャンセルしました。',
    }[result];
  } catch (error) {
    console.warn(error);
    if (preparedMp4 === video) status.textContent = '動画を保存できませんでした。もう一度お試しください。';
  } finally {
    if (preparedMp4 === video) $('webm').disabled = false;
  }
};
function createDriveTracker(carLength, interval) {
  const origin = { ...roi };
  const initialHeading = Math.atan2(front.y - rear.y, front.x - rear.x);
  let lastFront = { heading: initialHeading, t: 0, turnRate: 0 };
  let previous = null;
  let lastFrame = null;
  return (time, source) => {
    const frame = grab(640, source);
    const guess = previous
      ? { x: previous.x + (previous.vx || 0) * interval, y: previous.y + (previous.vy || 0) * interval }
      : { x: origin.x + origin.w / 2, y: origin.y + origin.h / 2 };
    const car = motionCar(lastFrame, frame, guess);
    if (car) {
      const priorHeading = previous?.heading ?? initialHeading;
      const sprite = captureSprite(frame, { ...car, heading: priorHeading }, time);
      const detected = fitCarRectangle(sprite, spriteMaskState, carLength);
      const rectangle = detected?.usable ? detected : null;
      const center = rectangle ?? car;
      const elapsed = previous ? time - previous.t : interval;
      const measuredTravel = measureTravel(data, time, center, carLength);
      const pose = followCarRectangle(rectangle, lastFront, time);
      const heading = measuredTravel === undefined ? pose.heading
        : headingAlongTravel(detected?.heading ?? pose.heading, measuredTravel, pose.heading);
      if (pose.reliable) lastFront = { heading, t: time, turnRate: pose.turnRate };
      const dx = previous ? center.x - previous.x : 0;
      const dy = previous ? center.y - previous.y : 0;
      const vx = dx / elapsed, vy = dy / elapsed;
      const speed = Math.hypot(vx, vy);
      const travel = measuredTravel ?? previous?.travel ?? heading;
      const drift = measuredTravel === undefined ? 0
        : Math.max(-90, Math.min(90, norm(heading - measuredTravel) * 180 / Math.PI));
      const pathDistance = (previous?.pathDistance ?? 0) + Math.hypot(dx, dy);
      previous = { t: time, x: center.x, y: center.y, heading, travel, speed, pathDistance, drift,
        quality: car.n, vx, vy, sprite };
      data.push(previous);
      autoDirector.update(previous, sprite !== null && measuredTravel !== undefined,
        isAutoZoomEnabled() ? hasLongAutoTrail : null, detected?.apparentLength);
      if (previous.sprite) chaseSamples.push(previous);
      roi = { ...roi, x: center.x - roi.w / 2, y: center.y - roi.h / 2 };
    }
    lastFrame = frame;
  };
}

async function completeVideoExport(originalFile, driveStart, rate, metrics, sourceStart = 0) {
  let message;
  if (!preparedMp4?.size || driveStart === undefined) {
    preparedMp4 = null;
    throw new Error('No recording of the source video');
  }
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
  const driveEnd = driveStart + v.duration;
  try {
    const timing = await DriftAudio.measureOutputFrameTiming(preparedMp4, driveStart, driveEnd, rate);
    metrics.push(`保存MP4の走行部分 ${timing.frames} コマ`);
    if (timing.frames > 1) {
      metrics.push(`最長フレーム間隔 ${Math.round(timing.longestGap * 1000)}ms、${Math.round(1500 / rate)}ms超 ${timing.longGaps} 回`);
    }
  } catch (error) {
    console.warn('Output frame timing could not be measured:', error);
    metrics.push('保存MP4のフレーム間隔は計測できませんでした。');
  }
  frameCheckRange = { start: driveStart, end: driveEnd };
  $('checkRepeatedFrames').disabled = false;
  $('checkRepeatedFrames').hidden = false;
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
    const carLength = Math.hypot(front.x - rear.x, front.y - rear.y);
    let trackDriveFrame = createDriveTracker(carLength, 1 / rate);
    autoDirector = new AutoDirector(carLength, v.videoWidth, v.videoHeight);
    const limitPreview = $('limitPreview').checked;
    const paceFrame = $('pacePreview').checked ? createFramePacer(rate) : null;
    const labelWidths = new Map();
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
    introOverlay = { card: introCard(canvas), duration: 1000 };
    await appendIntro(canvas, introOverlay.card, animate);
    const driveStart = outputIndex / rate;
    const frameCount = Math.max(1, Math.ceil(v.duration * rate - .000001));
    let index = 0, previewFrames = 0, nextPreviewAt = 0, nextProgressAt = 0;
    let hadZoomCrop = false;
    let source = null;
    let sourceTime;
    let reusedSourceFrames = 0;
    const progress = $('progress');
    for await (const sample of session.frames(frameCount)) {
      if (index >= frameCount) break;
      if (paceFrame) await paceFrame();
      const time = index / rate;
      if (sample) {
        source = sample.canvas;
      }
      if (!source) throw new Error('No source video frame could be decoded');
      if (sample && sample.timestamp !== sourceTime) {
        trackDriveFrame(time, source);
        sourceTime = sample.timestamp;
      } else {
        reusedSourceFrames++;
      }
      if (time >= strobeTrack.nextSlot * strobeInterval) {
        collectStrobeStamps(strobeTrack, data, time, carLength);
      }
      const crop = zoomCropAt(time);
      paintDriveFrame(ctx, time, { source, crop });
      if (!limitPreview || time + .0001 >= nextPreviewAt || Boolean(crop) !== hadZoomCrop) {
        drawRecordedPreview(canvas);
        previewFrames++;
        nextPreviewAt = time + 1 / 15;
      }
      hadZoomCrop = Boolean(crop);
      paintIntroOverlay(ctx, time * 1000);
      if (!introOverlay) paintModeLabel(ctx, labelWidths);
      await session.addFrame(outputIndex++);
      index++;
      if (time >= nextProgressAt) {
        progress.textContent = `フレーム単位で書き出し中… ${Math.round(index / frameCount * 100)}% / ${index} コマ`;
        nextProgressAt = time + .2;
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    if (index !== frameCount) throw new Error('Input ended before all output frames were written');
    trackDriveFrame = null;

    releaseCanvas(introOverlay?.card);
    introOverlay = null;
    await fadeTrailOut(canvas, rate, { source, animate, preview: false });
    releaseCanvas(source);
    await appendEndCard(canvas, animate);
    releaseAnalysisImages();
    preparedMp4 = await session.finish();
    const sourceStart = session.sourceStart;
    await session.close();
    session = null;
    releaseCanvas(canvas);
    const metrics = [
      '書き出し方式 フレーム単位',
      `走行プレビューの速度 ${paceFrame ? '等速優先' : '処理速度に合わせる'}`,
      `保存用の合成 ${index} / ${frameCount} コマ（設定 ${rate}fps）`,
      `同じ入力コマを再利用 ${reusedSourceFrames} コマ`,
      `走行中のプレビュー描画 ${previewFrames} 回（${limitPreview ? '最大15fps・ズーム切替時を除く' : '間引きなし'}）`,
    ];
    progress.textContent = await completeVideoExport(originalFile, driveStart, rate, metrics, sourceStart);
    $('frameMetrics').textContent = metrics.join('\n');
    return true;
  } finally {
    frameExportInProgress = false;
    releaseCanvas(introOverlay?.card);
    introOverlay = null;
    try {
      await session?.close();
    } finally {
      releaseCanvas(canvas);
    }
  }
}

async function analyzeAndExport(originalFile) {
  const preferFrames = $('preferFrameExport').checked;
  if (preferFrames) {
    const savedBackground = backgroundFrame;
    try {
      if (await exportFrameByFrame(originalFile)) return;
    } catch (error) {
      console.warn('Frame export failed, falling back to real-time recording:', error);
      preparedMp4 = null;
      releaseAnalysisImages();
      backgroundFrame = savedBackground;
      data = [];
      spriteMaskState = null;
      roi = { ...selectedCarBox };
    }
  }
  await exportInRealTime(originalFile, preferFrames);
}

async function exportInRealTime(originalFile, fellBack) {
  const rate = Number($('rate').value);
  const interval = 1 / rate;
  const carLength = Math.hypot(front.x - rear.x, front.y - rear.y);
  autoDirector = new AutoDirector(carLength, v.videoWidth, v.videoHeight);
  let trackDriveFrame = createDriveTracker(carLength, interval);
  const type = ['video/mp4;codecs=avc1.42E01E', 'video/mp4'].find(
    mimeType => window.MediaRecorder?.isTypeSupported(mimeType)
  );

  v.pause();
  await seekVideo(0);
  v.playbackRate = 1;

  let exporter;
  let recordStart;
  let driveStart;
  let lastSample = -Infinity;
  let nextProgressAt = 0;
  const progress = $('progress');
  const labelWidths = new Map();
  const limitPreview = $('limitPreview').checked;
  let lastExportSlot = -1;
  let hadZoomCrop = false;
  let nextPreviewAt = 0;
  let previousPresentedFrames;
  let missedCallbacks = 0, composedFrames = 0, previewFrames = 0;
  let animationFrame;
  let removeListeners = () => {};

  try {
    if (type) {
      const canvas = document.createElement('canvas');
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      const ctx = canvas.getContext('2d');
      const card = introCard(canvas);
      const stream = canvas.captureStream(rate);
      exporter = { canvas, ctx, stream };
      const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16000000 });
      exporter.recorder = recorder;
      const chunks = exporter.chunks = [];
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      exporter.done = new Promise(resolve => {
        recorder.onstop = () => {
          const result = new Blob(chunks, { type: 'video/mp4' });
          chunks.length = 0;
          resolve(result);
        };
        recorder.onerror = () => resolve(null);
      });
      recordStart = performance.now();
      recorder.start();
      introOverlay = { card, start: null, duration: 1000 };
      await appendIntro(canvas, card);
    }

    const inputBefore = v.getVideoPlaybackQuality?.();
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
          const presented = metadata?.presentedFrames;
          if (presented !== undefined) {
            if (previousPresentedFrames !== undefined) {
              missedCallbacks += Math.max(0, presented - previousPresentedFrames - 1);
            }
            previousPresentedFrames = presented;
          }
          const shouldTrack = time - lastSample >= interval * .85;
          if (shouldTrack) {
            trackDriveFrame(time, v);
            lastSample = time;
            if (time >= nextProgressAt) {
              progress.textContent = `等速解析中… ${Math.round(time / v.duration * 100)}% / ${data.length} フレーム`;
              nextProgressAt = time + .2;
            }
          }
          if (time >= strobeTrack.nextSlot * strobeInterval) {
            collectStrobeStamps(strobeTrack, data, time, carLength);
          }
          let previewPainted = false;
          const crop = zoomCropAt(time);
          const zoomChanged = Boolean(crop) !== hadZoomCrop;
          const previewDue = !limitPreview || time + .0001 >= nextPreviewAt || zoomChanged;
          // Multiple source frames can fall in the same recording slot (for example, 60 fps input).
          const exportSlot = Math.floor((time + .0001) * rate);
          if (exporter && exportSlot > lastExportSlot) {
            lastExportSlot = exportSlot;
            const now = performance.now();
            if (driveStart === undefined) {
              // Map source time zero onto the recorded canvas timeline.
              driveStart = Math.max(0, (now - recordStart) / 1000 - time);
              introOverlay.start = now;
            }
            paintDriveFrame(exporter.ctx, time, { crop });
            composedFrames++;
            if (crop && previewDue) {
              // Copy the finished scene before adding the recording-only title and mode label.
              drawRecordedPreview(exporter.canvas);
              previewPainted = true;
            }
            paintIntroOverlay(exporter.ctx);
            if (!introOverlay) paintModeLabel(exporter.ctx, labelWidths);
          }
          if (!previewPainted && previewDue &&
              (shouldTrack || isStrobeSelected() || isAutoSelected() || crop || zoomChanged)) {
            draw(time);
            previewPainted = true;
          }
          if (previewPainted) {
            previewFrames++;
            nextPreviewAt = time + 1 / 15;
          }
          hadZoomCrop = Boolean(crop);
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
    const inputAfter = v.getVideoPlaybackQuality?.();
    const inputDrops = inputBefore && inputAfter
      ? `${inputAfter.droppedVideoFrames - inputBefore.droppedVideoFrames} / ${inputAfter.totalVideoFrames - inputBefore.totalVideoFrames} コマ`
      : '計測不可';
    const metrics = [
      fellBack ? '書き出し方式 リアルタイム（フレーム単位から切替）' : '書き出し方式 リアルタイム',
      `元動画のドロップ ${inputDrops}`,
      `通知で拾えなかったコマ ${previousPresentedFrames === undefined ? '計測不可' : missedCallbacks}`,
      `保存用の合成 ${composedFrames} コマ（設定 ${rate}fps）`,
      `走行中のプレビュー描画 ${previewFrames} 回（${limitPreview ? '最大15fps・ズーム切替時を除く' : '間引きなし'}）`,
    ];
    trackDriveFrame = null;

    let message = 'このブラウザではMP4を書き出せません。';
    if (exporter) {
      releaseCanvas(introOverlay?.card);
      introOverlay = null;
      await fadeTrailOut(exporter.canvas, rate);
      await appendEndCard(exporter.canvas);
      releaseAnalysisImages();
      if (exporter.recorder.state !== 'inactive') exporter.recorder.stop();
      let finishTimer;
      try {
        preparedMp4 = await Promise.race([
          exporter.done,
          new Promise((_, reject) => {
            finishTimer = setTimeout(() => reject(new Error('MP4 recorder did not finish')), 15000);
          }),
        ]);
      } finally {
        clearTimeout(finishTimer);
      }
      exporter.stream.getTracks().forEach(track => track.stop());
      releaseCanvas(exporter.canvas);
      message = await completeVideoExport(originalFile, driveStart, rate, metrics);
    }
    if (!exporter && isStrobeSelected()) {
      await animateFrames(strobeFinishDuration(), rate, elapsed => draw(v.duration, strobeFinishOpacity(elapsed)));
    }
    $('progress').textContent = message;
    $('frameMetrics').textContent = metrics.join('\n');
    $('csv').disabled = $('png').disabled = !data.length;
    render();
    draw();
  } finally {
    removeListeners();
    cancelAnimationFrame(animationFrame);
    clearPendingVideoFrames();
    v.pause();
    if (exporter) {
      const { recorder, stream, canvas, chunks } = exporter;
      if (recorder) {
        recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
        if (recorder.state !== 'inactive') recorder.stop();
      }
      stream.getTracks().forEach(track => track.stop());
      if (chunks) chunks.length = 0;
      releaseCanvas(canvas);
    }
  }
}
function releaseCanvas(canvas) {
  if (canvas?.width || canvas?.height) canvas.width = canvas.height = 0;
}

function releaseSprite(sprite) {
  releaseCanvas(sprite?.canvas);
}

function releaseAnalysisImages() {
  autoDirector = null;
  chaseSamples.length = 0;
  strobeTrack.stamps.length = 0;
  strobeTrack.nextSlot = 1;
  for (const row of data) {
    releaseSprite(row.sprite);
    row.sprite = null;
  }
  releaseCanvas(backgroundSurface);
  backgroundFrame = backgroundSurface = spriteMaskState = spriteWorkspace = null;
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
  const origin = v.currentTime;
  const frames = [];
  const count = 15;
  for (let i = 0; i < count; i++) {
    await seekVideo(Math.min(v.duration - .001, v.duration * (i + .5) / count));
    frames.push(grab());
    $('progress').textContent = `背景を生成中… ${i + 1}/${count}`;
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  const background = combineBackgroundFrames(frames);
  await seekVideo(origin);
  return background;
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
        paintAfterimages(ctx, v.duration, false, opacity);
        if (preview) draw(v.duration, opacity);
      } else {
        paintAfterimages(ctx, v.duration, false, 1, 1 - Math.min(1, elapsed / 900));
      }
    });
  } finally { releaseCanvas(lead); }
}
async function resetVideoForAnalysis() {
  v.pause();
  v.removeAttribute('src');
  v.load();
  await loadSelectedVideo(objectURL, videoSelection?.signal);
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
  ctx.font = `italic 700 ${fontSize}px "Bradley Hand", "Comic Sans MS", cursive`;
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
function endTrail(canvas) {
  const trail = document.createElement('canvas');
  trail.width = canvas.width;
  trail.height = canvas.height;
  const ctx = trail.getContext('2d');
  ctx.globalCompositeOperation = 'multiply';
  for (let i = 0; i < data.length; i += 3) {
    const { sprite } = data[i];
    if (!sprite) continue;
    ctx.globalAlpha = .15 + .24 * i / data.length;
    ctx.drawImage(sprite.canvas, sprite.x - sprite.w / 2, sprite.y - sprite.h / 2, sprite.w, sprite.h);
  }
  return trail;
}

async function appendEndCard(canvas, animate = animateFrames) {
  const { width, height } = canvas;
  const trail = endTrail(canvas);
  const last = document.createElement('canvas');
  last.width = width;
  last.height = height;
  try {
    last.getContext('2d').drawImage(canvas, 0, 0);
    const ctx = canvas.getContext('2d');
    const paper = ctx.createRadialGradient(width * .5, height * .45, 0,
      width * .5, height * .45, Math.max(width, height) * .72);
    paper.addColorStop(0, '#fff');
    paper.addColorStop(1, '#f3f0e7');
    const fade = (elapsed, start, duration) => {
      const progress = Math.max(0, Math.min(1, (elapsed - start) / duration));
      return progress * progress * (3 - 2 * progress);
    };
    await animate(3400, 30, elapsed => {
      // Let the trail come into focus while the room can still be recognized.
      const paperOpacity = fade(elapsed, 420, 1950);
      if (paperOpacity < 1) ctx.drawImage(last, 0, 0);
      ctx.save();
      ctx.globalAlpha = paperOpacity;
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = fade(elapsed, 120, 1000);
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(trail, 0, 0);
      ctx.restore();

      if (elapsed > 2400) {
        ctx.save();
        ctx.globalAlpha = fade(elapsed, 2400, 350);
        handTitle(ctx, width, height * .92, true);
        ctx.restore();
      }
    });
  } finally {
    releaseCanvas(trail);
    releaseCanvas(last);
  }
}
function introCard(canvas){let W=canvas.width,H=canvas.height,card=document.createElement('canvas');card.width=W;card.height=H;let x=card.getContext('2d'),sprite=introSprite,heading=Math.atan2(front.y-rear.y,front.x-rear.x),w=Math.min(W*.42,(sprite?.w||roi.w)*2.3),h=(sprite?.h||roi.h)*w/(sprite?.w||roi.w),cx=W/2,cy=H*.47;x.fillStyle='#fdfcf8';x.fillRect(0,0,W,H);let glow=x.createRadialGradient(cx,cy,0,cx,cy,Math.max(W,H)*.6);glow.addColorStop(0,'#fff');glow.addColorStop(1,'#f0eee5');x.fillStyle=glow;x.fillRect(0,0,W,H);if(sprite){for(let i=3;i>0;i--){x.save();x.globalAlpha=.1*i;x.globalCompositeOperation='multiply';x.drawImage(sprite.canvas,cx-w/2-Math.cos(heading)*w*.13*i,cy-h/2-Math.sin(heading)*h*.13*i,w,h);x.restore()}x.drawImage(sprite.canvas,cx-w/2,cy-h/2,w,h)}handTitle(x,W,H*.84,true);return card}
function appendIntro(canvas, card, animate = animateFrames) {
  const ctx = canvas.getContext('2d');
  return animate(900, 30, () => ctx.drawImage(card, 0, 0));
}
$('analyze').onclick = async () => {
  if (isAnalyzing) return;
  const fileInput = $('file');
  const originalFile = fileInput.files[0];
  if (!originalFile || !roi || !front || !rear) return;

  $('analyze').disabled = $('webm').disabled = fileInput.disabled = true;
  $('boxBtn').disabled = true;
  roi = { ...selectedCarBox };
  $('saveStatus').textContent = '';
  preparedMp4 = null;
  resetFrameDiagnostics();
  $('limitPreview').disabled = $('pacePreview').disabled = $('preferFrameExport').disabled = true;
  spriteMaskState = null;
  introOverlay = null;
  data = [];
  isAnalyzing = true;
  $('box').classList.remove('calibrate');
  clearPendingVideoFrames();
  try {
    state('動画を初期状態へ戻しています…');
    await resetVideoForAnalysis();
    state('動画から背景を生成中…');
    backgroundFrame = await buildBackground();
    await analyzeAndExport(originalFile);
    if (preparedMp4) state('完了しました。');
  } catch (error) {
    console.error(error);
    state('書き出しに失敗しました。もう一度お試しください。');
    $('progress').textContent = '';
  } finally {
    releaseAnalysisImages();
    releaseCanvas(introOverlay?.card);
    introOverlay = null;
    isAnalyzing = false;
    roi = selectedCarBox && { ...selectedCarBox };
    draw();
    $('boxBtn').disabled = false;
    $('limitPreview').disabled = $('pacePreview').disabled = $('preferFrameExport').disabled = false;
    if (mode === 'tap') $('box').classList.add('calibrate');
    fileInput.disabled = false;
    $('webm').disabled = !preparedMp4;
    ready();
  }
};
})();
