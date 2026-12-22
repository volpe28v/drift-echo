import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const api = runInNewContext(readPageScripts('perspective.js','replay-course.js','replay-view.js','replay-shift.js') +
  '\n({groundGuideForTilt,createGroundProjection,replaySourceCamera,replayShiftAt,replayShiftCamera,planShiftTour,replayTourAt})');
const course = { origin:{x:320,y:180}, carLength:80, points:[{t:1,x:1,z:0,heading:0},{t:9,x:0,z:1,heading:0}], duration:10 };

test('the filmed floor returns to the original pixels with and without perspective correction', () => {
  for (const [w,h] of [[640,360],[360,640]]) {
    const guide=api.groundGuideForTilt(w,h,38);
    for (const projection of [null,api.createGroundProjection(guide.corners,guide.ratio,guide.eye)]) {
      const source=api.replaySourceCamera({...course,projection},w,h);
      for (const [u,v] of [[25,45],[w*.6,h*.7],[w-10,h-10]]) {
        const p=projection ? projection.toGround(u,v) : {x:u,y:v};
        const [x,y,z]=source((p.x-320)/80,0,(p.y-180)/80);
        assert.ok(z>0);
        assert.ok(Math.abs(w/2+x*576/z-u)<1e-6);
        assert.ok(Math.abs(h/2-y*576/z-v)<1e-6);
      }
    }
  }
});

test('source dissolves and camera movement never overlap, even with untracked ends', () => {
  for (const t of [0,1,9,10]) assert.equal(api.replayShiftAt(course,t).mix,0);
  assert.equal(api.replayShiftAt(course,5).lift,1);
  for (let i=0;i<=300;i++) {
    const shift=api.replayShiftAt(course,i/30);
    if (shift.lift>0) assert.equal(shift.mix,1);
    if (shift.mix<1) assert.equal(shift.lift,0);
  }
});

test('resizing the export does not move the filmed center or corners', () => {
  for (const factor of [2,2/3]) {
    const project = api.replaySourceCamera({...course,sourceWidth:640,sourceHeight:360},640*factor,360*factor);
    for (const [a,b] of [[0,0],[4,2.25],[-4,-2.25]]) {
      const [x,y,z] = project(a,0,b);
      assert.ok(Math.abs(x*576*factor/z - a*80*factor)<1e-6);
      assert.ok(Math.abs(-y*576*factor/z - b*80*factor)<1e-6);
    }
  }
});

const editor = runInNewContext(readPageScripts('perspective.js','replay-course.js','replay-shift.js','replay-smoke.js') +
  '\n({replayShiftShot,replayShiftShotTime,replayShiftAt,paintShiftSmoke})');

test('each camera shortcut selects its own shot and never overrides a dissolve', () => {
  for (const i of [0,1,2]) {
    const t=editor.replayShiftShotTime(course,i);
    assert.equal(editor.replayShiftShot(course,t),i);
  }
  for(let i=0;i<=300;i++) {
    const at=i/30, index=editor.replayShiftShot(course,at);
    if(index>=0) assert.equal(editor.replayShiftAt(course,at).mix,1);
    if(editor.replayShiftAt(course,at).lift<1) assert.equal(index,-1);
  }
});

test('filmed footage draws a smoke-only pass at the source camera and skips expired clouds', () => {
  const draws=[];
  const car={paint(ctx,project,params){draws.push(params)}};
  const puffs=[{x:0,z:0,t:.9,offsetX:0,offsetZ:0,vx:0,vz:0,life:1,size:.1,growth:.3,rise:.2,alpha:.8}];
  for (const t of [0,1,2]) editor.paintShiftSmoke({canvas:{width:640,height:360}},course,car,puffs,t,1);
  assert.equal(draws.length,1);
  assert.equal(draws[0].hidden,true);
  assert.equal(draws[0].smoke.length,1);
  assert.equal(draws[0].smoke[0].x,0);
});

test('direct size matches the selected silhouette and falls back when unreliable', () => {
  const fit = runInNewContext(readPageScripts('perspective.js','replay-course.js','replay-shift.js') +
    '\nfitShiftScale', { readLiveryMesh: () => [{ corners: [[-.5,0,0],[.5,0,0]] }] });
  const drive = { ...course, sourceWidth:640, sourceHeight:360, breadth:.43, carScale:.75 };
  const selection = { time:1, detectedRectangle:{ usable:true, length:72, heading:0 } };
  assert.equal(fit(drive, selection), .9);
  selection.detectedRectangle.length = 200;
  assert.equal(fit(drive, selection), .75);
  selection.groundRectangle = {usable:true, frame:[{x:20,y:30},{x:100,y:30}]};
  assert.equal(fit(drive, selection), 1);
  selection.detectedRectangle = null;
  assert.equal(fit(drive, selection), .75);
});

// Enough of the editor's screen to press its buttons and play its video.
function openShiftEditor() {
  const made = {}, drawn = [], exported = [];
  let frame;
  function node(tag, parent, name, key) {
    const element = {
      tag, key, hidden: false, dataset: {}, attributes: {}, parentElement: parent, value: '', paused: true, readyState: 4, seeking: false,
      currentTime: 0, classList: { toggle() {} }, getContext: () => ({}), focus() {}, load() {},
      setAttribute(name, value) { this.attributes[name] = value; }, removeAttribute() {},
      play() { this.paused = false; this.onplay?.(); return Promise.resolve(); },
      pause() { if (!this.paused) { this.paused = true; this.onpause?.(); } },
    };
    if (key) made[key] = element;
    if (tag === 'video') made.video = element;
    return element;
  }
  const button = (parent, name, key, run) => Object.assign(node('button', parent, name, key), { onclick: run });
  const viewer = { duration: 10, shiftTime: i => 3 + i, shiftShot: () => -1,
    drawShiftTo(_ctx, time, _video, options) { drawn.push({ time, ...options }); return { inside: false }; } };
  const create = runInNewContext(readPageScripts('replay-shift.js', 'shift-editor.js') + '\ncreateShiftEditor', {
    uiText: key => key, bindUiText(_element, render) { render(); }, setUiText(element, key) { element.textContent = key; },
    formatTimelineTime: String, requestAnimationFrame(next) { frame = next; return 1; }, cancelAnimationFrame() { frame = undefined; },
  });
  const editor = create({ stage: {}, node, button, viewer, close() {}, exportMovie: settings => exported.push(settings), sizeInput: { value: '100' } });
  return { editor, made, drawn, exported, step() { const next = frame; frame = undefined; next?.(); } };
}

test('the 3D car stays laid over the footage while it plays, and is never exported that way', () => {
  const { editor, made, drawn, exported, step } = openShiftEditor();
  editor.open('blob:drive', 0, false);
  assert.equal(made.video.paused, false);
  made.shiftCompare.onclick();
  // Turning it on leaves the video playing where it is.
  assert.equal(made.video.paused, false);
  assert.equal(made.video.currentTime, 0);
  assert.equal(made.shiftCompare.attributes['aria-pressed'], 'true');
  assert.equal(drawn.at(-1).compare, true);
  const before = drawn.length;
  made.video.currentTime = 1;
  step();
  assert.equal(drawn.length, before + 1);
  assert.deepEqual([drawn.at(-1).time, drawn.at(-1).compare], [1, true]);
  // Pausing and playing again keeps the two cars together.
  made.replayPlay.onclick();
  made.replayPlay.onclick();
  assert.equal(made.video.paused, false);
  assert.equal(drawn.at(-1).compare, true);
  made.shiftCompare.onclick();
  assert.equal(drawn.at(-1).compare, false);

  // Turned on at the very start of a paused video, it goes to where the car is in the picture.
  made.video.pause();
  made.video.currentTime = 0;
  made.shiftCompare.onclick();
  assert.equal(made.video.currentTime, 4);
  made.shiftMake.onclick();
  assert.equal(exported.at(-1).compare, false);
});

test('the tour is one take: it drops in low behind the car at its deepest slide and climbs high at another time', () => {
  // Two laps of a circle in 40 seconds, sliding the most at 22 seconds.
  const points = Array.from({ length: 401 }, (_, i) => {
    const t = i / 10, turn = t * Math.PI / 10;
    return { t, x: 3 * Math.cos(turn), z: 3 * Math.sin(turn), heading: turn + Math.PI / 2 };
  });
  const lap = { ...course, points, duration: 40 };
  const slides = points.map(({ t }) => t === 22 ? 60 : t === 4 ? 80 : 20);
  const plan = api.planShiftTour(lap, slides);
  // The deeper slide at 4 seconds is passed over, because the footage is still showing there.
  assert.equal(plan.low, 22);
  assert.ok(Math.abs(plan.high - 40 * .38) < 1e-9);
  // A drive that never slid gets it in the middle.
  assert.equal(api.planShiftTour(lap, points.map(() => null)).low, 20);

  const eyeAt = (time, toured = true) => {
    const shift = api.replayShiftAt(lap, time);
    if (toured) shift.tour = api.replayTourAt(plan, time);
    return api.replayShiftCamera(lap, time, 640, 360, shift, 1);
  };
  const usual = eyeAt(22, false), low = eyeAt(22), high = eyeAt(plan.high);
  assert.ok(low.eyeHeight < usual.eyeHeight * .5, `${low.eyeHeight} under ${usual.eyeHeight}`);
  assert.ok(high.eyeHeight > eyeAt(plan.high, false).eyeHeight * 2);
  // Low, the lens sits behind the car on the way it came and looks the way it goes.
  const car = points[220], travel = car.heading;
  const back = [low.eyeX - car.x, low.eyeZ - car.z];
  assert.ok(back[0] * Math.cos(travel) + back[1] * Math.sin(travel) < -1.5);
  assert.ok(Math.abs(back[0] * -Math.sin(travel) + back[1] * Math.cos(travel)) < .4);
  // Away from both moves it is the circling lens, untouched.
  for (const time of [8, 10, 25, 26, 30]) {
    const [a, b] = [eyeAt(time), eyeAt(time, false)];
    assert.deepEqual([a.eyeX, a.eyeHeight, a.eyeZ], [b.eyeX, b.eyeHeight, b.eyeZ]);
  }
  // Nothing in the take jumps: from one frame to the next the lens moves a little.
  let last = eyeAt(0), furthest = 0;
  for (let frame = 1; frame <= 1200; frame++) {
    const now = eyeAt(frame / 30);
    furthest = Math.max(furthest, Math.hypot(now.eyeX - last.eyeX, now.eyeHeight - last.eyeHeight, now.eyeZ - last.eyeZ));
    last = now;
  }
  assert.ok(furthest < .2, String(furthest));
});
