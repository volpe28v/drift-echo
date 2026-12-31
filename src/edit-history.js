const editHistoryLimit = 5;
const videoHashChunkSize = 4 * 1024 * 1024;

async function hashEditVideo(file, subtle, signal) {
  const chunkHashes = new Uint8Array(Math.ceil(file.size / videoHashChunkSize) * 32);
  for (let offset = 0, chunk = 0; offset < file.size; offset += videoHashChunkSize, chunk++) {
    signal?.throwIfAborted();
    const bytes = await file.slice(offset, offset + videoHashChunkSize).arrayBuffer();
    const hash = await subtle.digest('SHA-256', bytes);
    chunkHashes.set(new Uint8Array(hash), chunk * 32);
  }
  signal?.throwIfAborted();
  const digest = await subtle.digest('SHA-256', chunkHashes);
  signal?.throwIfAborted();
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

// An edit as it was read from the storage, which other pages can write to as well. A part that is not as it is written here
// is left out, and is made from the video again as if it had never been kept.
function soundEdit(edit) {
  const { selection, background, analysis } = edit, mask = selection?.mask, frame = background?.frame, frames = analysis?.frames;
  const broken = {};
  if (mask && !(Number.isInteger(mask.w) && Number.isInteger(mask.h) && mask.w > 0 && mask.h > 0 && mask.w * mask.h <= savedPictureArea)) {
    broken.selection = null;
  }
  if (background && !(frame && savedPixelsHold(frame.p, frame.W, frame.H) && ArrayBuffer.isView(frame.noise) &&
      frame.noise.length === frame.W * frame.H && Number.isFinite(frame.scale) && frame.scale > 0)) broken.background = null;
  if (analysis && !(Object.prototype.toString.call(frames) === '[object Map]' &&
      Array.from(frames.values()).every(entry => entry && typeof entry === 'object'))) broken.analysis = null;
  return Object.keys(broken).length ? { ...edit, ...broken } : edit;
}

function createEditHistory(platform) {
  let storage, subtle;
  try {
    storage = platform.indexedDB;
    subtle = platform.crypto?.subtle;
  } catch {
    // An origin without storage can still edit videos in memory.
  }
  let database;
  function open() {
    database ??= new Promise((resolve, reject) => {
      const request = storage.open('drift-echo-edits', 1);
      request.onupgradeneeded = () => {
        const records = request.result.createObjectStore('edits', { keyPath: 'id' });
        records.createIndex('size', 'size');
        records.createIndex('updated', 'updated');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Edit history is unavailable'));
    }).catch(error => { database = undefined; throw error; });
    return database;
  }

  async function read(operation) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('edits', 'readonly');
      const request = operation(transaction.objectStore('edits'));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function write(record) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('edits', 'readwrite');
      const records = transaction.objectStore('edits');
      records.put(record);
      const ordered = records.index('updated').openKeyCursor(null, 'prev');
      let count = 0;
      ordered.onsuccess = () => {
        const cursor = ordered.result;
        if (!cursor) return;
        if (++count > editHistoryLimit) records.delete(cursor.primaryKey);
        cursor.continue();
      };
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
  }

  return {
    async find(file, signal) {
      if (!storage || !subtle || !file.size || !file.slice) return null;
      if (!await read(records => records.index('size').count(file.size))) return null;
      const id = await hashEditVideo(file, subtle, signal);
      const record = await read(records => records.get(id));
      return { id, record: record && soundEdit(record) };
    },
    async save(file, id, edit) {
      if (!storage || !subtle || !file.size || !file.slice) return;
      const record = { ...edit, id: id ?? await hashEditVideo(file, subtle), size: file.size, updated: Date.now() };
      try {
        await write(record);
      } catch (error) {
        if (error?.name !== 'QuotaExceededError') throw error;
        try {
          await write({ ...record, background: null });
        } catch (retryError) {
          if (retryError?.name !== 'QuotaExceededError') throw retryError;
          await write({ ...record, background: null, analysis: null });
        }
      }
      return record.id;
    },
  };
}
