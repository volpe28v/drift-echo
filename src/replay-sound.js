// The stretches of a 3D video that ride in the car, from whether each of its pictures does.
// A ride that reaches either end runs past it, so that the sound does not fade there.
function replayCabinCuts(inside, rate) {
  const cuts = [];
  for (let index = 0; index <= inside.length; index++) {
    if (inside[index] && !inside[index - 1]) cuts.push({ start: index ? index / rate : -1 });
    if (!inside[index] && inside[index - 1]) cuts.at(-1).end = index < inside.length ? index / rate : index / rate + 1;
  }
  return cuts;
}

// Brings the motor close while the 3D replay rides in the car, as the onboard cuts of the finished video do.
// The replay plays its sound as it is until the first ride. From then on the sound passes through here.
// Returns a function to tell whether the replay rides in the car now.
function createReplaySound(video, tone) {
  const fade = .05, range = 2, kinds = { low: 'lowshelf', band: 'peaking', high: 'highshelf' };
  let audio, outside, cabin, wanted = false, level = 0;

  function connect() {
    if (outside || audio.state !== 'running') return;
    // Sound that plays through a sleeping context is silent, so it is taken over only once the context runs.
    const { bands, closeness, limit } = tone(), source = audio.createMediaElementSource(video);
    outside = audio.createGain();
    cabin = audio.createGain();
    cabin.gain.value = 0;
    let last = source;
    for (const { type, frequency, decibels } of bands) {
      const filter = audio.createBiquadFilter();
      filter.type = kinds[type];
      filter.frequency.value = frequency;
      filter.gain.value = decibels;
      filter.Q.value = .71;
      last.connect(filter);
      last = filter;
    }
    const push = audio.createGain(), shaper = audio.createWaveShaper(), curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) curve[i] = limit((i / (curve.length - 1) * 2 - 1) * range);
    push.gain.value = closeness / range;
    shaper.curve = curve;
    last.connect(push).connect(shaper).connect(cabin).connect(audio.destination);
    source.connect(outside).connect(audio.destination);
    level = 0;
    update();
  }

  function wake() {
    if (!audio || audio.state === 'running') return;
    Promise.resolve(audio.resume()).catch(() => {});
  }

  function start() {
    const Context = window.AudioContext ?? window.webkitAudioContext;
    if (!Context) return;
    // Sound that passes through here would fall silent with an iPhone's mute switch, unlike a video's own.
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
    audio = new Context({ latencyHint: 'interactive' });
    audio.onstatechange = connect;
    // A browser lets the sound start only from a tap or a key.
    video.addEventListener('play', wake);
    window.addEventListener('pointerup', wake, true);
    window.addEventListener('keydown', wake, true);
    connect();
    wake();
  }

  let held = false;
  function update() {
    if (!outside || held) return;
    const next = wanted ? 1 : 0;
    if (next === level) return;
    level = next;
    const now = audio.currentTime;
    for (const [gain, value] of [[cabin.gain, next], [outside.gain, 1 - next]]) {
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(value, now + fade);
    }
  }

  const route = inside => {
    wanted = Boolean(inside);
    if (wanted && !audio) start();
    update();
  };
  // Guard both signal paths during an explicit rewind. Do not create a new
  // AudioContext for listeners still using the original native audio.
  route.hold = () => {
    if (!outside) return null;
    held = true;
    for (const node of [outside,cabin]) {
      node.gain.cancelScheduledValues(audio.currentTime);
      node.gain.setValueAtTime(0,audio.currentTime);
    }
    return () => {
      held = false;
      level = wanted ? 1 : 0;
      const now = audio.currentTime;
      for (const [node,value] of [[outside,1-level],[cabin,level]]) {
        node.gain.cancelScheduledValues(now);
        node.gain.setValueAtTime(0,now);
        node.gain.setValueAtTime(0,now+.012);
        node.gain.linearRampToValueAtTime(value,now+.030);
      }
    };
  };
  return route;
}
