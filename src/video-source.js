function createVideoSource(video, timeoutMs = 15000) {
  let selected = null;
  const selectionChanged = () => new DOMException('Video selection changed', 'AbortError');

  function wait(events, ready, begin, signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) { reject(selectionChanged()); return; }
      let settled = false;
      const settle = error => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        for (const name of events) video.removeEventListener(name, check);
        video.removeEventListener('error', failed);
        signal?.removeEventListener('abort', aborted);
        if (error) reject(error);
        else resolve();
      };
      const failed = () => settle(new Error(video.error?.message || 'Video could not be loaded'));
      const aborted = () => settle(selectionChanged());
      const check = () => {
        if (ready()) settle();
      };
      const timer = setTimeout(() => settle(new Error('Video load or seek timed out')), timeoutMs);
      for (const name of events) video.addEventListener(name, check);
      video.addEventListener('error', failed);
      signal?.addEventListener('abort', aborted, { once: true });
      try {
        begin();
        if (video.error) failed();
        else check();
      } catch (error) {
        settle(error);
      }
    });
  }

  function seek(time, signal = selected?.controller.signal) {
    const target = Math.max(0, Math.min(video.duration, time));
    const atTarget = () => Math.abs(video.currentTime - target) < .001;
    return wait(['seeked', 'loadeddata', 'canplay'], () => atTarget() && !video.seeking && video.readyState >= 2, () => {
      if (!atTarget() || video.readyState < 2) video.currentTime = target;
    }, signal);
  }

  async function load(entry) {
    const signal = entry.controller.signal;
    await wait(['loadedmetadata'], () => video.readyState >= 1, () => {
      video.src = entry.url;
      video.load();
    }, signal);
    if (signal.aborted) throw selectionChanged();
    if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error('No usable video track');
    }
    await seek(Math.min(.01, video.duration / 2), signal);
    if (signal.aborted) throw selectionChanged();
  }

  function unload() {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  function close() {
    if (!selected) return;
    selected.controller.abort();
    unload();
    URL.revokeObjectURL(selected.url);
    selected = null;
  }

  return {
    get signal() { return selected?.controller.signal; },
    close,
    async open(file) {
      close();
      const entry = { url: URL.createObjectURL(file), controller: new AbortController() };
      selected = entry;
      try {
        await load(entry);
      } catch (error) {
        if (selected === entry) {
          selected = null;
          unload();
          URL.revokeObjectURL(entry.url);
        }
        throw error;
      }
    },
    async reset() {
      if (!selected) throw new Error('No video selected');
      const entry = selected;
      unload();
      await load(entry);
    },
    seek,
    async withRestoredPosition(work, signal = selected?.controller.signal) {
      const origin = video.currentTime;
      let restoreAfterFailure = false;
      try {
        return await work(time => seek(time, signal));
      } catch (error) {
        restoreAfterFailure = true;
        throw error;
      } finally {
        if (!signal?.aborted) {
          try {
            await seek(origin, signal);
          } catch (error) {
            if (!restoreAfterFailure) throw error;
          }
        }
      }
    },
  };
}
