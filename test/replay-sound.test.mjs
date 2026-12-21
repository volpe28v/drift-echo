import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { cabinTone } from '../src/cabin-sound.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const source = readPageScripts('replay-sound.js');

// A stand-in for the browser's sound, which remembers what was connected and where each level was sent.
function fakeSound(state = 'running') {
  const made = [], listeners = {};
  const node = kind => {
    const param = () => ({ value: kind === 'gain' ? 1 : 0, ramps: [], cancelScheduledValues() {}, setValueAtTime() {},
      linearRampToValueAtTime(value, time) { this.ramps.push([value, time]); this.value = value; } });
    const made_ = { kind, to: [], gain: param(), frequency: param(), Q: param(),
      connect(next) { this.to.push(next); return next; } };
    made.push(made_);
    return made_;
  };
  class Context {
    constructor() {
      Context.made = this;
      this.state = state;
      this.currentTime = 10;
      this.destination = node('destination');
      this.resumed = 0;
    }
    resume() {
      this.resumed++;
      return Promise.resolve();
    }
    createMediaElementSource(video) { return Object.assign(node('source'), { video }); }
    createGain() { return node('gain'); }
    createBiquadFilter() { return node('filter'); }
    createWaveShaper() { return node('shaper'); }
  }
  const video = { addEventListener: (name, heard) => { listeners[name] = heard; } };
  const window = { AudioContext: Context, addEventListener: (name, heard) => { listeners[name] = heard; } };
  const navigator = { audioSession: { type: 'auto' } };
  const { createReplaySound } = runInNewContext(source + '\n({ createReplaySound })', { window, navigator });
  return { Context, made, listeners, video, navigator, createReplaySound };
}

test('a 3D video knows the stretches that ride in the car, and a ride at either end does not fade there', () => {
  const { replayCabinCuts } = runInNewContext(source + '\n({ replayCabinCuts })');
  const cuts = inside => JSON.parse(JSON.stringify(replayCabinCuts(inside, 10)));
  assert.deepEqual(cuts([false, false, false]), []);
  assert.deepEqual(cuts([]), []);
  assert.deepEqual(cuts([false, true, true, false, true, false]), [{ start: .1, end: .3 }, { start: .4, end: .5 }]);
  assert.deepEqual(cuts([true, true, true]), [{ start: -1, end: 1.3 }]);
  assert.deepEqual(cuts([true, false, true]), [{ start: -1, end: .1 }, { start: .2, end: 1.3 }]);
});

test('the video keeps its own sound until the replay first rides in the car', () => {
  const { Context, video, navigator, createReplaySound } = fakeSound();
  const sound = createReplaySound(video, () => cabinTone);
  sound(false);
  assert.equal(Context.made, undefined);
  assert.equal(navigator.audioSession.type, 'auto');
  sound(true);
  assert.ok(Context.made);
  // An iPhone's mute switch would otherwise silence the video from here on.
  assert.equal(navigator.audioSession.type, 'playback');
});

test('riding in the car brings the motor close with the same tone as the onboard cuts, and leaving gives the room back', () => {
  const { made, video, createReplaySound } = fakeSound();
  const sound = createReplaySound(video, () => cabinTone);
  sound(true);
  const [source] = made.filter(node => node.kind === 'source');
  assert.equal(source.video, video);
  const filters = made.filter(node => node.kind === 'filter');
  assert.deepEqual(filters.map(filter => [filter.type, filter.frequency.value, filter.gain.value]),
    [['lowshelf', 500, -6], ['peaking', 1400, 7], ['highshelf', 6000, -8]]);
  const [shaper] = made.filter(node => node.kind === 'shaper');
  const [outside, cabin, push] = made.filter(node => node.kind === 'gain');
  // The curve rounds off the peaks exactly as the saved sound does, for a signal pushed by the same amount.
  const at = value => shaper.curve[Math.round((value / 2 + 1) / 2 * (shaper.curve.length - 1))];
  for (const value of [-1.5, -.5, 0, .5, 1, 1.5]) assert.ok(Math.abs(at(value) - cabinTone.limit(value)) < 1e-6);
  assert.equal(push.gain.value * 2, cabinTone.closeness);
  // source -> filters -> push -> shaper -> cabin -> out, beside source -> outside -> out
  assert.deepEqual(source.to, [filters[0], outside]);
  assert.deepEqual([filters[0].to, filters[1].to, filters[2].to, push.to, shaper.to], [[filters[1]], [filters[2]], [push], [shaper], [cabin]]);
  assert.equal(cabin.to[0].kind, 'destination');
  assert.equal(outside.to[0].kind, 'destination');

  assert.deepEqual([cabin.gain.ramps, outside.gain.ramps], [[[1, 10.05]], [[0, 10.05]]]);
  sound(true);
  assert.equal(cabin.gain.ramps.length, 1);
  sound(false);
  assert.deepEqual([cabin.gain.ramps.at(-1), outside.gain.ramps.at(-1)], [[0, 10.05], [1, 10.05]]);
});

test('a browser that holds the sound back keeps the video untouched until a tap lets it start', async () => {
  const { Context, made, listeners, video, createReplaySound } = fakeSound('suspended');
  const sound = createReplaySound(video, () => cabinTone);
  sound(true);
  const context = Context.made;
  assert.equal(made.some(node => node.kind === 'source'), false);
  assert.equal(context.resumed, 1);
  listeners.pointerup();
  listeners.play();
  assert.equal(context.resumed, 3);
  context.state = 'running';
  context.onstatechange();
  const [outside, cabin] = made.filter(node => node.kind === 'gain');
  assert.deepEqual([cabin.gain.value, outside.gain.value], [1, 0]);
  // Once it runs there is nothing to wake, and the video is not taken over a second time.
  listeners.keydown();
  context.onstatechange();
  assert.equal(context.resumed, 3);
  assert.equal(made.filter(node => node.kind === 'source').length, 1);
});

test('without sound to work with, the replay plays as before', () => {
  const { createReplaySound } = runInNewContext(source + '\n({ createReplaySound })', { window: {}, navigator: {} });
  const sound = createReplaySound({ addEventListener() {} }, () => cabinTone);
  sound(true);
  sound(false);
});

test('rewind silences both garage paths and fades in the selected seat', () => {
  const { made, video, createReplaySound } = fakeSound();
  const sound = createReplaySound(video, () => cabinTone);
  assert.equal(sound.hold(), null);
  sound(true);
  const [outside,cabin] = made.filter(n => n.kind === 'gain');
  const resets = [];
  for (const node of [outside,cabin]) node.gain.setValueAtTime = value => resets.push(value);
  const resume = sound.hold();
  assert.deepEqual(resets,[0,0]);
  sound(false);
  assert.equal(cabin.gain.ramps.length,1);
  resume();
  assert.equal(outside.gain.ramps.at(-1)[0],1);
  assert.equal(cabin.gain.ramps.at(-1)[0],0);
});
