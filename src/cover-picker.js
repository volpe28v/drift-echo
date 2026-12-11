function createCoverPicker({ section, video, slider, timeValue, onChange, onError }) {
  const source = createVideoSource(video);
  let seekController;
  let pending = false;
  let hasFrame = false;

  async function select(time) {
    if (!source.signal || slider.disabled) return;
    seekController?.abort();
    const controller = new AbortController();
    seekController = controller;
    slider.value = String(time);
    timeValue.textContent = formatTimelineTime(slider.valueAsNumber);
    slider.setAttribute('aria-valuetext', timeValue.textContent);
    hasFrame = false;
    pending = true;
    onChange();
    try {
      await source.seek(slider.valueAsNumber, controller.signal);
      if (!controller.signal.aborted) hasFrame = true;
    } catch (error) {
      if (!controller.signal.aborted) onError(error);
    } finally {
      if (seekController === controller) {
        seekController = undefined;
        pending = false;
        onChange(false);
      }
    }
  }

  function close() {
    seekController?.abort();
    seekController = undefined;
    source.close();
    section.hidden = slider.disabled = true;
    pending = hasFrame = false;
  }

  slider.oninput = () => void select(slider.valueAsNumber);
  return {
    select,
    close,
    get pending() { return pending; },
    get hasFrame() { return hasFrame && video.readyState >= 2 && !video.seeking; },
    get visible() { return !section.hidden; },
    set locked(locked) { slider.disabled = locked || section.hidden; },
    async open(file, defaultTime, frameInterval) {
      close();
      pending = true;
      const loading = source.open(file);
      const signal = source.signal;
      onChange(false);
      try {
        await loading;
        if (signal.aborted) return;
        slider.max = String(Math.max(0, Math.floor((video.duration - frameInterval) * 100) / 100));
        section.hidden = slider.disabled = false;
        await select(defaultTime);
      } catch (error) {
        if (!signal.aborted) onError(error);
      } finally {
        if (!signal.aborted) {
          pending = false;
          onChange(false);
        }
      }
    },
    async image() {
      if (!this.hasFrame) throw new Error('Cover frame is unavailable');
      const canvas = video.ownerDocument.createElement('canvas');
      const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      try {
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        return await new Promise((resolve, reject) => canvas.toBlob(blob => {
          if (blob) resolve(blob);
          else reject(new Error('Could not create the cover image'));
        }, 'image/jpeg', .92));
      } finally {
        canvas.width = canvas.height = 0;
      }
    },
  };
}
