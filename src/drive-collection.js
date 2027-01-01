// Drives that are kept on this device, to be opened again in the garage without their video.
// What is kept is what a drive was read as, not the course made of it: the course is made again each time it is
// opened, so that a drive saved today is shown by whatever makes courses then.
const savedDriveVersion = 1;
// As many as the garage has frames for on its wall.
const savedDrivePhotos = 8;

// Every page of this address can write to the same storage, and so could another version of this one. What is read from
// there is looked at before it is used, against bounds that lie well above what is written here.
// The longest drive that is opened again, in seconds. Its silence takes 8000 bytes for each of them.
const savedDriveLength = 3600;
// The reading of such a drive as text, with thirty samples a second of some 1400 letters each.
const savedTextLength = savedDriveLength * 30 * 2048;
// As many pixels as a canvas can have on a phone.
const savedPictureArea = 4096 * 4096;

// The photo of a record as an address for a picture. Only one that lies in the record itself is shown: any other would be
// fetched from somewhere.
function savedPhotoAddress(photo) {
  return typeof photo === 'string' && photo.startsWith('data:image/') ? photo : '';
}

// Whether pixels are as many as their width and height tell.
function savedPixelsHold(pixels, width, height) {
  return Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 && width * height <= savedPictureArea &&
    ArrayBuffer.isView(pixels) && pixels.length === width * height * 4;
}

// Whether the garage can be opened on a reading. What is missing altogether is left to the making of the course.
function savedReadingHolds({ duration, background }, samples) {
  return (duration === undefined || (Number.isFinite(duration) && duration > 0 && duration <= savedDriveLength)) &&
    (!background || savedPixelsHold(background.p, background.W, background.H)) &&
    Array.isArray(samples) && samples.every(sample => sample && typeof sample === 'object' && !(Math.abs(sample.t) > savedDriveLength));
}

// A reading as text. Pictures and other things that are not plain values are left out, and a value that is not there
// is told apart from a key that is not there, which the making of a course looks at.
function savedDriveText(samples) {
  return JSON.stringify(samples, (_key, value) => {
    if (value === undefined) return null;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      // A plain thing has nothing above it but the root of all things.
      const kind = Object.getPrototypeOf(value);
      if (kind !== null && Object.getPrototypeOf(kind) !== null) return null;
    }
    return value;
  });
}

// Text is kept small where the browser can pack it, and as it is where it cannot.
async function packSavedText(text) {
  if (typeof CompressionStream !== 'function') return { text };
  const packed = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return { gzip: await new Response(packed).arrayBuffer() };
}

async function unpackSavedText(kept) {
  if (typeof kept?.text === 'string') return kept.text.length > savedTextLength ? null : kept.text;
  if (!kept?.gzip || typeof DecompressionStream !== 'function') return null;
  // A little that is packed can be a great deal of text, so it is counted as it comes out.
  const reader = new Blob([kept.gzip]).stream().pipeThrough(new DecompressionStream('gzip')).getReader(), parts = [];
  let length = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    length += part.value.byteLength;
    if (length > savedTextLength) {
      reader.cancel().catch(() => {});
      return null;
    }
    parts.push(part.value);
  }
  return new Response(new Blob(parts)).text();
}

// A sound of nothing, as long as a drive: what the garage's clock plays where there is no video to play.
function silentDriveSound(seconds, rate = 8000) {
  const count = Math.max(1, Math.ceil(seconds * rate)), bytes = new DataView(new ArrayBuffer(44 + count));
  const word = (at, text) => { for (let i = 0; i < text.length; i++) bytes.setUint8(at + i, text.charCodeAt(i)); };
  word(0, 'RIFF');
  bytes.setUint32(4, 36 + count, true);
  word(8, 'WAVEfmt ');
  bytes.setUint32(16, 16, true);
  bytes.setUint16(20, 1, true);
  bytes.setUint16(22, 1, true);
  bytes.setUint32(24, rate, true);
  bytes.setUint32(28, rate, true);
  bytes.setUint16(32, 1, true);
  bytes.setUint16(34, 8, true);
  word(36, 'data');
  bytes.setUint32(40, count, true);
  // Eight bits a sample are silent in the middle of their range.
  new Uint8Array(bytes.buffer, 44).fill(128);
  return new Blob([bytes.buffer], { type: 'audio/wav' });
}

// The course of a kept drive, made the way a drive that was just read is made.
function savedDriveCourse(data, samples) {
  const guide = data.projection;
  const projection = guide ? createGroundProjection(guide.corners, guide.ratio, guide.eye) : null;
  if (guide && !projection) return null;
  const course = createReplayCourse(samples, projection, data.car, data.width, data.height, data.duration);
  if (!course) return null;
  course.lengthMm = data.lengthMm;
  // The car's own picture is not kept, only the colors that were read from it.
  if (data.paint) course.paint = data.paint;
  return course;
}

// The photo of a drive for the wall: the place it was driven at, with the line of the car over it.
function drawDrivePhoto(canvas, background, course) {
  const ctx = canvas.getContext('2d'), { width, height } = canvas;
  ctx.fillStyle = '#20262b';
  ctx.fillRect(0, 0, width, height);
  if (!background?.p || !(background.W > 0) || !(background.H > 0)) return;
  const picture = Object.assign(canvas.ownerDocument.createElement('canvas'), { width: background.W, height: background.H });
  picture.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(background.p), background.W, background.H), 0, 0);
  // The whole place fills the photo: what does not fit its shape is cut off at both sides alike.
  const fit = Math.max(width / background.W, height / background.H);
  const left = (width - background.W * fit) / 2, top = (height - background.H * fit) / 2;
  ctx.drawImage(picture, left, top, background.W * fit, background.H * fit);
  ctx.fillStyle = 'rgba(10, 14, 18, .28)';
  ctx.fillRect(0, 0, width, height);
  // The line is the drive as the garage replays it, laid back over the picture it was read from: smooth as the car
  // drove, where the readings of single frames shake.
  const sourceWidth = course.sourceWidth || background.W, sourceHeight = course.sourceHeight || background.H;
  const camera = replaySourceCamera(course, sourceWidth, sourceHeight), focal = groundFocalLength(sourceWidth, sourceHeight);
  const scale = background.W / sourceWidth * fit;
  drawDrivePhotoLine(ctx, course, point => {
    const [across, up, deep] = camera(point.x, 0, point.z);
    return deep > 0 ? [left + (sourceWidth / 2 + across * focal / deep) * scale, top + (sourceHeight / 2 - up * focal / deep) * scale] : null;
  });
}

// The line of a drive over its photo. `place` tells where a point of the floor falls on it, if it does.
function drawDrivePhotoLine(ctx, course, place) {
  const line = [];
  for (const point of course.points) {
    const at = place(point);
    if (at) line.push({ t: point.t, x: at[0], y: at[1] });
  }
  ctx.lineJoin = ctx.lineCap = 'round';
  for (const [color, wide] of [['rgba(10, 14, 18, .7)', 5], ['#ffc247', 2.2]]) {
    ctx.beginPath();
    let last = null;
    for (const point of line) {
      // A long silence is a car lost and found again, not a line it drove.
      if (last && point.t - last.t < .5) ctx.lineTo(point.x, point.y);
      else ctx.moveTo(point.x, point.y);
      last = point;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = wide * ctx.canvas.width / 320;
    ctx.stroke();
  }
}

// What is written under the photo of a drive: the day it was kept, how long it is, and its widest angle. A day that is none
// is left out, so that the photo can still be taken down.
function drivePhotoCaption(card, language) {
  const day = new Intl.DateTimeFormat(language === 'en' ? 'en' : 'ja', { year: 'numeric', month: 'short', day: 'numeric' });
  const seconds = Math.round(Number.isFinite(card.duration) ? card.duration : 0);
  const saved = new Date(Number.isFinite(card.saved) ? card.saved : NaN);
  return [Number.isNaN(saved.getTime()) ? '' : day.format(saved), `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
    Number.isFinite(card.peak) ? `${Math.round(card.peak)}°` : ''].filter(Boolean).join('   ');
}

// Where the kept drives are: one small record each for the wall, and the reading itself beside it.
function createDriveCollection(platform) {
  let storage;
  try {
    storage = platform.indexedDB;
  } catch {
    // An origin without storage keeps nothing, and the garage shows no way to.
  }
  let database;
  function open() {
    database ??= new Promise((resolve, reject) => {
      const request = storage.open('drift-echo-drives', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('drives', { keyPath: 'id' });
        request.result.createObjectStore('readings', { keyPath: 'id' });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Saved drives are unavailable'));
    }).catch(error => { database = undefined; throw error; });
    return database;
  }
  async function run(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(['drives', 'readings'], mode);
      const result = work(transaction.objectStore('drives'), transaction.objectStore('readings'));
      transaction.oncomplete = () => resolve(result?.result);
      transaction.onabort = transaction.onerror = () => reject(transaction.error);
    });
  }
  // Reads a record and puts it back changed in one go, so that one taken down meanwhile does not come back.
  function change(name, id, make) {
    return run('readwrite', (drives, readings) => {
      const store = name === 'drives' ? drives : readings, found = store.get(id);
      found.onsuccess = () => { if (found.result) store.put(make(found.result)); };
    });
  }

  return {
    available: Boolean(storage),
    // The newest first.
    async list() {
      if (!storage) return [];
      const all = await run('readonly', drives => drives.getAll());
      const time = ({ saved }) => Number.isFinite(saved) ? saved : 0;
      return all.filter(drive => drive.version === savedDriveVersion).sort((a, b) => time(b) - time(a));
    },
    // Null for a drive that is not there, or is not as it was written.
    async read(id) {
      if (!storage) return null;
      const reading = await run('readonly', (_drives, readings) => readings.get(id));
      if (!reading || reading.version !== savedDriveVersion) return null;
      const text = await unpackSavedText(reading.samples);
      const samples = text ? JSON.parse(text) : null;
      if (!savedReadingHolds(reading, samples)) return null;
      // Without the colors of its video the car can still be driven.
      const liveries = reading.liveries && Object.fromEntries(Object.entries(reading.liveries)
        .filter(([, image]) => !image || savedPixelsHold(image.pixels, image.width, image.height)));
      return { ...reading, samples, ...(liveries && { liveries }) };
    },
    // `card` is what the wall shows, and `reading` all that the garage needs to show the drive again.
    async save(card, reading, samples) {
      if (!storage) return null;
      const id = card.id ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const packed = await packSavedText(savedDriveText(samples));
      await run('readwrite', (drives, readings) => {
        drives.put({ ...card, id, version: savedDriveVersion, saved: card.saved ?? Date.now() });
        readings.put({ ...reading, id, version: savedDriveVersion, samples: packed });
      });
      return id;
    },
    // The choices made in the garage of a kept drive stay with it.
    async choose(id, choice) {
      if (!storage) return;
      await change('readings', id, reading => ({ ...reading, effects: { ...reading.effects, ...choice } }));
    },
    // Another photo for a kept drive, which keeps its place on the wall.
    async picture(id, photo) {
      if (!storage) return;
      await change('drives', id, card => ({ ...card, photo }));
    },
    async remove(id) {
      if (!storage) return;
      await run('readwrite', (drives, readings) => {
        drives.delete(id);
        readings.delete(id);
      });
    },
  };
}
