import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from '../test-support/page-context.mjs';
import { hiddenFrom, openGarages } from '../test-support/garage-room.mjs';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const api = runInNewContext(readPageScripts('perspective.js','replay-course.js','replay-view.js','replay-shift.js') +
  '\n({groundGuideForTilt,createGroundProjection,replaySourceCamera,replayShiftAt,replayShiftCamera,planShiftTour,replayTourAt,replayShiftShot,replayShiftShotTime,replaySolidAt})');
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
function openShiftEditor(Audio) {
  const made = {}, drawn = [], exported = [];
  let frame;
  function node(tag, parent, name, key) {
    const element = {
      tag, key, hidden: false, dataset: {}, attributes: {}, parentElement: parent, value: '', paused: true, readyState: 4, seeking: false,
      currentTime: 0, classList: { toggle() {} }, getContext: () => ({ drawImage(picture) { made.shot = picture; } }), focus() {}, load() {},
      setAttribute(name, value) { this.attributes[name] = value; }, removeAttribute() {},
      play() { this.paused = false; this.onplay?.(); return Promise.resolve(); },
      pause() { if (!this.paused) { this.paused = true; this.onpause?.(); } },
    };
    if (key) made[key] = element;
    if (tag === 'video') made.video = element;
    element.name = name;
    (made.all ??= []).push(element);
    return element;
  }
  const button = (parent, name, key, run) => Object.assign(node('button', parent, name, key), { onclick: run });
  const viewer = { duration: 10, shiftTime: (i, count, footage) => footage ? 3 + i : (i + .5) * 10 / count, shiftShot: () => -1,
    drawShiftTo(_ctx, time, _video, options) { drawn.push({ time, ...options }); return { gap: false }; } };
  const create = runInNewContext(readPageScripts('replay-shift.js', 'shift-editor.js') + '\ncreateShiftEditor', { replayGarageStyles: { loft: {}, wood: {} }, replayLaidPlaces: { dirt: { dusty: true } },
    uiText: key => key, bindUiText(_element, render) { render(); }, setUiText(element, key) { element.textContent = key; },
    Audio, formatTimelineTime: String, requestAnimationFrame(next) { frame = next; return 1; }, cancelAnimationFrame() { frame = undefined; },
  });
  const editor = create({ stage: {}, node, button, viewer, close() {}, exportMovie: (settings, progress) => { exported.push(settings); made.progress = progress; }, sizeInput: { value: '100' },
    backdropInput: made.garage = { value: 'loft', onchange({ target }) { this.chosen = target.value; },
      options: [['loft', 'replayGarageLoft'], ['wood', 'replayGarageWood'], ['dirt', 'replayBackdropDirt']].map(([value, i18n]) => ({ value, dataset: { i18n } })) },
    floorInput: made.floor = { value: 'video', onchange({ target }) { this.chosen = target.value; },
      options: [['video', 'replayFloorVideo'], ['track', 'replayFloorTrack']].map(([value, i18n]) => ({ value, dataset: { i18n } })) } });
  return { editor, made, drawn, exported, viewer, step() { const next = frame; frame = undefined; next?.(); } };
}

test('the 3D car stays laid over the footage while it plays, and is never exported that way', () => {
  const { editor, made, drawn, exported, step } = openShiftEditor();
  editor.open('blob:drive', 0, false);
  assert.equal(made.video.paused, false);
  made.shiftKindShift.onclick();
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

test('the eye flies between the cameras only where that is chosen, and only where there are two or more', () => {
  const { editor, made, drawn, exported } = openShiftEditor();
  editor.open('blob:drive', 0, false);
  const line = made.all.find(node => node.name === 'shiftGlide'), box = made.all.find(node => node.parentElement === line && node.tag === 'input');
  // One camera has nothing to fly to, and nothing is asked of the drawing.
  assert.deepEqual([line.hidden, box.checked, 'glide' in drawn.at(-1)], [true, false, false]);
  made.shiftAddCamera.onclick();
  assert.deepEqual([line.hidden, 'glide' in drawn.at(-1)], [false, false]);
  box.checked = true;
  box.onchange();
  assert.equal(drawn.at(-1).glide, true);
  // Taking the second camera away takes the flight with it, and keeps the choice for the next one.
  const remove = made.all.filter(node => node.name === 'shiftRemove')[1];
  remove.onclick();
  assert.deepEqual([line.hidden, 'glide' in drawn.at(-1)], [true, false]);
  made.shiftAddCamera.onclick();
  assert.deepEqual([box.checked, drawn.at(-1).glide], [true, true]);
  // The movie is made as it is watched.
  made.shiftMake.onclick();
  assert.equal(exported.at(-1).glide, true);
  // Another video starts with everything as it was at first.
  editor.open('blob:other', 0, false);
  made.shiftAddCamera.onclick();
  assert.deepEqual([box.checked, 'glide' in drawn.at(-1)], [false, false]);
});

test('one studio makes both kinds of movie, each from as many 3D cameras as are chosen', async () => {
  const { editor, made, drawn, exported } = openShiftEditor();
  editor.open('blob:drive', 0, false);
  const lines = made.all.filter(node => node.name === 'shiftShot');
  const parts = line => made.all.filter(node => node.parentElement === line);
  const shown = () => lines.filter(line => !line.hidden).length;
  // It opens on 3D alone, the first of the two kinds, in the garage.
  assert.deepEqual([made.shiftKindSolid.attributes['aria-pressed'], made.shiftCompare.hidden, drawn.at(-1).footage], ['true', true, false]);
  assert.ok(made.all.indexOf(made.shiftKindSolid) < made.all.indexOf(made.shiftKindShift));
  // The footage turning into 3D starts with one camera that circles the car: a single take on the filmed floor.
  made.shiftKindShift.onclick();
  assert.equal(made.shiftKindShift.attributes['aria-pressed'], 'true');
  assert.deepEqual([shown(), made.shiftCompare.hidden], [1, false]);
  assert.deepEqual({ ...drawn.at(-1), time: 0, cameras: Array.from(drawn.at(-1).cameras) },
    { time: 0, scale: 1, smoke: 'white', compare: false, cameras: ['orbit'], footage: true, surroundings: 'video' });
  // The smoke is white, the dust of a rally, or none.
  const smoke = made.all.find(part => part.name === 'shiftSmoke');
  assert.equal(smoke.value, 'white');
  smoke.value = 'dust';
  smoke.onchange();
  assert.equal(drawn.at(-1).smoke, 'dust');
  smoke.value = 'none';
  smoke.onchange();
  assert.equal(drawn.at(-1).smoke, false);
  smoke.value = 'white';
  smoke.onchange();
  // The only camera cannot be taken away.
  assert.equal(parts(lines[0]).at(-1).hidden, true);

  // Each camera added is a cut. A movie that is playing plays on, and a still one goes to the middle of the new shot.
  made.shiftAddCamera.onclick();
  const [, menu, remove] = parts(lines[1]);
  assert.deepEqual([shown(), made.video.paused, made.video.currentTime, remove.hidden], [2, false, 0, false]);
  assert.deepEqual(Array.from(drawn.at(-1).cameras), ['orbit', 'orbit']);
  remove.onclick();
  made.video.pause();
  made.shiftAddCamera.onclick();
  assert.deepEqual([shown(), made.video.currentTime], [2, 4]);
  menu.value = 'monitor';
  menu.onchange();
  assert.deepEqual(Array.from(drawn.at(-1).cameras), ['orbit', 'monitor']);
  // A camera that is changed is the same: a still movie has gone to its shot, and one that is playing plays on.
  assert.deepEqual([made.video.paused, made.video.currentTime], [true, 4]);
  made.video.currentTime = 1;
  made.video.play();
  menu.value = 'drone';
  menu.onchange();
  assert.deepEqual([made.video.paused, made.video.currentTime, Array.from(drawn.at(-1).cameras)], [false, 1, ['orbit', 'drone']]);
  made.video.pause();
  menu.value = 'monitor';
  menu.onchange();

  // Making stops the preview and keeps the studio open, for the word on how it goes and the button to save.
  const making = made.shiftMake.onclick();
  assert.deepEqual(Array.from(exported.at(-1).cameras), ['orbit', 'monitor']);
  assert.deepEqual([made.video.paused, made.shiftMake.disabled, made.shiftKindSolid.disabled, menu.disabled], [true, true, true, true]);
  const before = drawn.length;
  made.video.onseeked();
  assert.equal(drawn.length, before);
  // Meanwhile the screen is a viewfinder that follows the frames as they are made, and it goes when the movie is done.
  const slate = made.all.find(part => part.name === 'shiftSlate'), word = name => slate && made.all.find(part => part.name === name).textContent;
  assert.deepEqual([slate.hidden, word('shiftCount'), word('shiftCam')], [false, '0', 'shiftFootage']);
  made.progress({ picture: 'frame', time: 5, done: 1 });
  assert.deepEqual([made.shot, word('shiftCount'), word('shiftCam'), word('shiftCode')], ['frame', '100', 'shiftFinishing', '5']);
  await making;
  assert.equal(slate.hidden, true);
  assert.deepEqual([made.shiftMake.disabled, made.shiftKindSolid.disabled, made.video.src], [false, false, 'blob:drive']);

  // 3D alone has no footage to lay the car over, is in the garage, and shares the whole drive among its cameras.
  assert.equal(made.shiftScene.parentElement.hidden, true);
  made.shiftKindSolid.onclick();
  assert.equal(made.shiftCompare.hidden, true);
  // The garage it runs in is the garage's own choice, changed from here and drawn at once.
  const scene = made.all.find(node => node.parentElement === made.shiftScene.parentElement && node.tag === 'select');
  assert.deepEqual([made.shiftScene.parentElement.hidden, scene.value], [false, 'loft']);
  // The places offered are the garage's own, by the same names.
  assert.deepEqual(made.all.filter(node => node.parentElement === scene).map(({ value, key }) => [value, key]),
    [['loft', 'replayGarageLoft'], ['wood', 'replayGarageWood'], ['dirt', 'replayBackdropDirt']]);
  const shownBefore = drawn.length;
  scene.value = 'wood';
  scene.onchange();
  assert.deepEqual([made.garage.value, made.garage.chosen, drawn.length], ['wood', 'wood', shownBefore + 1]);
  assert.deepEqual([drawn.at(-1).footage, drawn.at(-1).surroundings], [false, undefined]);
  // So is the floor of it, which only a garage has.
  const line = made.replayFloor.parentElement, floor = made.all.find(node => node.parentElement === line && node.tag === 'select');
  assert.deepEqual([line.hidden, floor.value], [false, 'video']);
  floor.value = 'track';
  floor.onchange();
  assert.deepEqual([made.floor.value, made.floor.chosen, drawn.length], ['track', 'track', shownBefore + 2]);
  scene.value = 'dirt';
  scene.onchange();
  assert.equal(line.hidden, true);
  scene.value = 'wood';
  scene.onchange();
  assert.deepEqual([line.hidden, floor.value], [false, 'track']);
  parts(lines[1])[0].onclick();
  assert.equal(made.video.currentTime, 7.5);
  remove.onclick();
  assert.equal(shown(), 1);
  await made.shiftMake.onclick();
  assert.deepEqual([Array.from(exported.at(-1).cameras), exported.at(-1).footage], [['orbit'], false]);
  // Up to six cameras, and the kind and the cameras are kept for the next visit.
  for (let i = 0; i < 5; i++) made.shiftAddCamera.onclick();
  assert.deepEqual([shown(), made.shiftAddCamera.hidden], [6, true]);
  made.shiftBack.onclick();
  editor.open('blob:drive', 0, false);
  assert.deepEqual([made.shiftKindSolid.attributes['aria-pressed'], shown()], ['true', 6]);
});

test('the tour is one take through the chase, the side, the front and the view from above', () => {
  // Two laps of a circle in 40 seconds, sliding the most at 22 seconds.
  const points = Array.from({ length: 401 }, (_, i) => {
    const t = i / 10, turn = t * Math.PI / 10;
    return { t, x: 3 * Math.cos(turn), z: 3 * Math.sin(turn), heading: turn + Math.PI / 2 };
  });
  const lap = { ...course, points, duration: 40 };
  const slidingAt = peak => points.map(({ t }) => t === peak ? 60 : t === 4 ? 80 : 20);
  const plan = api.planShiftTour(lap, slidingAt(22)), views = (...given) => Array.from(api.planShiftTour(...given).order);
  // The take runs from 12 to 28 seconds, which is room for four views. The deeper slide at 4 seconds is passed over,
  // because the footage is still showing there, and the car is met head on at the one at 22.
  assert.deepEqual(views(lap, slidingAt(22)), ['chase', 'beside', 'front', 'above']);
  assert.deepEqual(views(lap, slidingAt(18)), ['beside', 'front', 'above', 'chase']);
  // A drive that never slid is met in the middle, a short one is only chased, and a long one also gets the tyre.
  assert.deepEqual(views(lap, points.map(() => null)), views(lap, slidingAt(22)));
  assert.deepEqual(views({ ...lap, points: points.slice(0, 101), duration: 10 }), ['chase']);
  const long = points.map(point => ({ ...point, t: point.t * 2 }));
  assert.deepEqual(views({ ...lap, points: long, duration: 80 }).sort(),
    ['above', 'beside', 'chase', 'front', 'tyre']);

  // Cut to as one shot among others, the take is in its first view from the first frame and in its last at the end.
  const shot = api.planShiftTour(lap, slidingAt(22), { start: 12, span: 16 });
  assert.equal(shot.order.length, 4);
  assert.deepEqual([12, 28].map(time => api.replayTourAt(shot, time - 1e-6 * (time > 20)).weight > .999), [true, true]);
  assert.equal(api.replayTourAt(plan, 12).weight, 0);

  const eyeAt = (time, toured = true) => {
    const shift = api.replayShiftAt(lap, time);
    if (toured) shift.tour = api.replayTourAt(plan, time);
    return api.replayShiftCamera(lap, time, 640, 360, shift, 1);
  };
  // Where the lens is from the car: ahead of it on the way it goes, and to its side.
  const from = time => {
    const eye = eyeAt(time), turn = time * Math.PI / 10, travel = turn + Math.PI / 2;
    const back = [eye.eyeX - 3 * Math.cos(turn), eye.eyeZ - 3 * Math.sin(turn)];
    return { ahead: back[0] * Math.cos(travel) + back[1] * Math.sin(travel),
      aside: back[0] * -Math.sin(travel) + back[1] * Math.cos(travel), height: eye.eyeHeight };
  };
  const [chase, beside, front, above] = [15.2, 18.4, 21.6, 24.8].map(from);
  assert.ok(chase.ahead < -1.5 && Math.abs(chase.aside) < .4, JSON.stringify(chase));
  assert.ok(Math.abs(beside.aside) > .9 && Math.abs(beside.ahead) < .4 && beside.height < .4, JSON.stringify(beside));
  assert.ok(front.ahead > 1.5 && Math.abs(front.aside) < .4 && front.height < .6, JSON.stringify(front));
  assert.ok(above.height > 8, JSON.stringify(above));
  // Before and after the take it is the circling lens, untouched.
  for (const time of [5, 11.9, 28.1, 35]) {
    const [a, b] = [eyeAt(time), eyeAt(time, false)];
    assert.deepEqual([a.eyeX, a.eyeHeight, a.eyeZ], [b.eyeX, b.eyeHeight, b.eyeZ]);
  }
  // Nothing in the take jumps: even climbing, the lens moves a third of a car length from one frame to the next.
  let last = eyeAt(0), furthest = 0;
  for (let frame = 1; frame <= 1200; frame++) {
    const now = eyeAt(frame / 30);
    furthest = Math.max(furthest, Math.hypot(now.eyeX - last.eyeX, now.eyeHeight - last.eyeHeight, now.eyeZ - last.eyeZ));
    last = now;
  }
  assert.ok(furthest < .35, String(furthest));
});

test('the 3D part is shared evenly among the cameras: the middle between the footage, the whole drive alone', () => {
  const lap = { ...course, points: [{ t: 0, x: 0, z: 0 }, { t: 100, x: 1, z: 0 }], duration: 100 };
  const shots = (count, footage) => [10, 34, 49, 51, 66, 90].map(time => api.replayShiftShot(lap, time, count, footage));
  assert.deepEqual(shots(1, true), [-1, 0, 0, 0, 0, -1]);
  assert.deepEqual(shots(2, true), [-1, 0, 0, 1, 1, -1]);
  assert.deepEqual(shots(3, true), [-1, 0, 1, 1, 2, -1]);
  assert.deepEqual(shots(2, false), [0, 0, 0, 1, 1, 1]);
  // A long drive turns to 3D as soon as one of 40 seconds does, and back as late: the car is in 3D from about five
  // seconds in until about five from the end, and the cameras share all that lies between.
  assert.ok(Math.abs(api.replayShiftShotTime(lap, 1, 2, true) - 68.4) < 1e-9);
  assert.deepEqual([3, 7, 93, 97].map(time => api.replayShiftAt(lap, time).mix), [0, 1, 1, 0]);
  assert.deepEqual([13, 14, 86, 87].map(time => api.replayShiftShot(lap, time, 1, true)), [-1, 0, 0, -1]);
  for (let time = 0; time <= 100; time += .25) {
    const shift = api.replayShiftAt(lap, time);
    if (shift.lift > 0) assert.equal(shift.mix, 1);
    if (shift.lift < 1) assert.equal(api.replayShiftShot(lap, time, 3, true), -1);
  }
  assert.ok(Math.abs(api.replayShiftAt(lap, 50).orbit - .5) < 1e-9);
  assert.equal(api.replayShiftShotTime(lap, 1, 4, false), 37.5);
  // Alone, the 3D is there from the first frame and the lens circles once over the drive.
  assert.deepEqual({ ...api.replaySolidAt(lap, 25) }, { mix: 1, lift: 1, orbit: .25 });
});

// A sound of 10 s as a phone has it: read only after `load` seconds, and silent while it finds a place, telling the place it
// is going to meanwhile. Going round is a seek too. `slow` tells how long the next one takes.
function phoneSound(slow, load) {
  return class {
    paused = true; at = 0; left = 0; seeks = 0; unread = load;
    constructor() { phoneSound.last = this; phoneSound.count = (phoneSound.count ?? 0) + 1; }
    get src() { return this.url; }
    set src(url) { Object.assign(this, { url, paused: true, at: 0, left: 0, unread: load }); }
    get readyState() { return this.unread > 0 ? 0 : 4; }
    get duration() { return this.unread > 0 ? NaN : 10; }
    get currentTime() { return this.at; }
    set currentTime(at) {
      this.at = Math.min(10, at);
      this.seeks++;
      if (this.readyState) this.left = slow();
    }
    get seeking() { return this.left > 0; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    // Whether it was heard for this long.
    run(seconds) {
      if (this.unread > 0) { this.unread -= seconds; return false; }
      if (this.left > 0) { this.left -= seconds; return false; }
      if (this.paused) return false;
      this.at += seconds;
      if (this.at >= 10) { this.at = 0; this.left = slow(); }
      return true;
    }
  };
}

// Opens the editor with such a sound. `watch` plays on for some seconds, and tells for what part of them the sound was heard
// and how far it is from the video at the end. The video takes `turn` frames to go round.
function watchTires(slow, load = 0, turn = 9) {
  const { editor, made, step } = openShiftEditor(phoneSound(slow, load));
  editor.open('blob:drive', 0, false, true, () => 'blob:tires');
  const sound = phoneSound.last, { video } = made;
  return { made, sound, video, watch(seconds) {
    let heard = 0;
    for (let i = 0; i < seconds * 60; i++) {
      video.currentTime += 1 / 60;
      if (video.currentTime >= 10) {
        // The sound runs on meanwhile.
        video.currentTime = 0;
        for (let wait = 0; wait < turn; wait++) sound.run(1 / 60);
        video.onseeked();
      }
      if (sound.run(1 / 60)) heard++;
      step();
    }
    const apart = Math.abs(video.currentTime - sound.currentTime);
    return { heard: heard / (seconds * 60), off: Math.min(apart, 10 - apart) };
  } };
}

for (const slow of [0, .05, .2, .5]) for (const load of [0, .6, 2]) {
  test(`the tires are heard the second time as well, where a sound takes ${load} s to be read and ${slow} s to find a place`, () => {
    const { made, sound, video, watch } = watchTires(() => slow, load);
    const heard = (part, { heard, off }) => assert.ok(heard >= part && off < .1, `heard ${heard}, ${off} s off`);
    watch(5);
    heard(.99, watch(4));
    // Round again by itself, twice.
    watch(3);
    heard(.99, watch(7));
    watch(3);
    heard(.99, watch(6));
    // Stopped, moved and played again.
    made.replayPlay.onclick();
    assert.equal(sound.paused, true);
    video.currentTime = 1;
    video.onseeked();
    made.replayPlay.onclick();
    watch(3);
    heard(.99, watch(4));
  });
}

test('the tires are heard in every round where the time to find a place is never the same', () => {
  for (let seed = 1; seed <= 20; seed++) {
    let state = seed;
    const slow = () => .2 + 1.3 * ((state = state * 48271 % 2147483647) / 2147483647);
    const { watch } = watchTires(slow);
    for (let round = 0; round < 8; round++) {
      const { heard } = watch(10);
      assert.ok(heard > .4, `seed ${seed}, round ${round}: heard ${heard}`);
    }
  }
});

test('the tires are not sent back where they go round just before the movie', () => {
  const { sound, watch } = watchTires(() => 0, 0, 0);
  sound.at = .05;
  watch(12);
  assert.equal(sound.seeks, 0);
});

test('tires that are sent ahead past the end come in at the start', () => {
  const { made, sound, video, watch } = watchTires(() => .5, 0, 0);
  // Learns how long it takes.
  video.currentTime = 2;
  watch(3);
  made.replayPlay.onclick();
  video.currentTime = 9.7;
  video.onseeked();
  const before = sound.seeks;
  made.replayPlay.onclick();
  assert.ok(watch(2).off < .1);
  assert.equal(sound.seeks - before, 1);
});

// After places that were found at a very uneven pace the sound is let be though it is off. That is for then alone.
function unevenTires() {
  const times = [.2, .9, .2, .9], tires = watchTires(() => times.shift() ?? .2);
  tires.sound.at = 5;
  tires.watch(6);
  return tires;
}

test('tires that are off are set right as the movie goes round', () => {
  const { watch } = unevenTires();
  assert.ok(watch(1).off > .1);
  watch(5);
  assert.ok(watch(1).off < .1);
});

test('tires that are off are set right as the movie is played again', () => {
  const { made, watch } = unevenTires();
  assert.ok(watch(1).off > .1);
  made.replayPlay.onclick();
  made.replayPlay.onclick();
  assert.ok(watch(2).off < .1);
});

// The editor over the garage's own voice, as the page has them: changing the place to or from earth changes the ground.
// `finish` ends the making of a sound that was asked for, the oldest first.
function voicedEditor(kind, tires) {
  const works = [], gone = [];
  let urls = 0;
  const { createEngineVoice } = runInNewContext(readPageScripts('engine-sound.js') + '\n({ createEngineVoice })', { console: { warn() {} }, Blob,
    URL: { createObjectURL: () => `blob:${++urls}`, revokeObjectURL: url => gone.push(url) } });
  const clock = { duration: 10, paused: true, currentTime: 0, playbackRate: 1, addEventListener() {}, play: async () => {} };
  const voice = createEngineVoice({ clock, tell() {}, read: async () => new Float32Array(8),
    work: (_filmed, engine, slide) => new Promise((resolve, reject) => works.push({ engine, ground: slide?.ground, resolve, reject })) });
  const opened = openShiftEditor(phoneSound(() => .2, .1)), { editor, made, step } = opened;
  const settle = () => new Promise(resolve => setTimeout(resolve, 2));
  const ground = place => voice.chooseTires(!tires ? 'off' : place === 'dirt' ? 'gravel' : 'asphalt');
  made.garage.onchange = ({ target }) => { ground(target.value); };
  phoneSound.count = 0;
  return { ...opened, voice, works, gone, clock, settle,
    async start() {
      voice.show('file', 'blob:drive', async () => ({}));
      voice.choose(kind);
      ground('loft');
      await settle();
    },
    async finish(fail = false) { const work = works.shift(); fail ? work.reject(new Error('no')) : work.resolve(new ArrayBuffer(4)); await settle(); return work; },
    open() { editor.open('blob:drive', 0, false, true, () => voice.url); },
    async choose(row, place) {
      const menu = made.all.find(part => part.parentElement === made[row].parentElement && part.tag === 'select');
      menu.value = place;
      menu.onchange();
      await settle();
    },
    play(seconds) { for (let i = 0; i < seconds * 60; i++) { made.video.currentTime += 1 / 60; phoneSound.last?.run(1 / 60); step(); } },
  };
}

for (const [row, tab] of [['shiftScene', 'shiftKindSolid'], ['shiftPlace', 'shiftKindShift']]) {
  test(`tires are heard on the new ground where the place is changed by ${row}, and keep to the movie that plays on`, async () => {
    const it = voicedEditor('off', true), { made, voice } = it;
    await it.start();
    assert.equal((await it.finish()).ground, 'asphalt');
    it.open();
    made[tab].onclick();
    const sound = phoneSound.last, first = sound.src;
    it.play(2);
    assert.deepEqual([first, sound.paused, made.video.muted], [voice.url, false, true]);
    for (const [place, ground] of [['dirt', 'gravel'], ['wood', 'asphalt']]) {
      const before = sound.src;
      await it.choose(row, place);
      // What was heard is gone. Until the new one is made the footage is heard.
      assert.ok(it.gone.includes(before));
      it.play(.5);
      assert.deepEqual([sound.paused, sound.src, made.video.muted, made.video.paused], [true, before, false, false]);
      assert.equal((await it.finish()).ground, ground);
      it.play(2);
      assert.notEqual(sound.src, before);
      assert.deepEqual([sound.src, sound.paused, made.video.muted, made.video.paused], [voice.url, false, true, false]);
      assert.ok(Math.abs(sound.currentTime - made.video.currentTime) < .1);
    }
    // The one that was started by a tap is the one that is heard all along.
    assert.equal(phoneSound.count, 1);
    // A place with the same ground makes nothing anew.
    await it.choose(row, 'loft');
    it.play(.5);
    assert.deepEqual([it.works.length, sound.paused, sound.src], [0, false, voice.url]);
  });
}

test('only the sound of the last place is taken up, and none once the editor is closed', async () => {
  const it = voicedEditor('off', true), { made, voice } = it;
  await it.start();
  await it.finish();
  it.open();
  const sound = phoneSound.last;
  await it.choose('shiftScene', 'dirt');
  await it.choose('shiftScene', 'wood');
  await it.finish();
  it.play(.5);
  assert.deepEqual([sound.paused, made.video.muted], [true, false]);
  await it.finish();
  it.play(1);
  assert.deepEqual([sound.src, sound.paused], [voice.url, false]);
  // Closed while the next one is made.
  await it.choose('shiftScene', 'dirt');
  const kept = sound.src;
  made.shiftBack.onclick();
  await it.finish();
  it.step();
  assert.deepEqual([sound.src, sound.paused, phoneSound.count], [kept, true, 1]);
  // Opened again it starts with the one that was made, and so it does the next time.
  for (let time = 0; time < 2; time++) {
    it.open();
    assert.deepEqual([phoneSound.last.src, phoneSound.last.paused, made.video.muted], [voice.url, false, true]);
    made.shiftBack.onclick();
  }
});

test('a still movie takes up the new sound as it is played, and the footage is heard where none could be made', async () => {
  const it = voicedEditor('off', true), { made, voice } = it;
  await it.start();
  await it.finish();
  it.open();
  const sound = phoneSound.last;
  made.replayPlay.onclick();
  await it.choose('shiftScene', 'dirt');
  await it.finish();
  assert.equal(sound.paused, true);
  made.replayPlay.onclick();
  assert.deepEqual([sound.src, sound.paused, made.video.muted], [voice.url, false, true]);
  await it.choose('shiftScene', 'wood');
  await it.finish(true);
  it.play(.5);
  assert.deepEqual([sound.paused, made.video.muted, made.video.paused], [true, false, false]);
  made.replayPlay.onclick();
  made.replayPlay.onclick();
  assert.deepEqual([sound.paused, made.video.muted, made.video.paused], [true, false, false]);
});

test('opened while the tires are made it has the sound of the footage, until it is played by a tap', async () => {
  const it = voicedEditor('off', true), { made, voice } = it;
  await it.start();
  it.open();
  await it.finish();
  it.play(.5);
  // A phone would not let a first sound start here.
  assert.deepEqual([phoneSound.count, made.video.muted], [0, false]);
  made.replayPlay.onclick();
  made.replayPlay.onclick();
  assert.deepEqual([phoneSound.last.src, phoneSound.last.paused, made.video.muted], [voice.url, false, true]);
});

test('an engine alone goes on as the place is changed, and without either the footage is heard', async () => {
  const engine = voicedEditor('six', false);
  await engine.start();
  await engine.finish();
  engine.open();
  const sound = phoneSound.last, { src } = sound;
  await engine.choose('shiftScene', 'dirt');
  engine.play(1);
  assert.deepEqual([engine.works.length, sound.src, sound.paused, engine.made.video.muted], [0, src, false, true]);
  const none = voicedEditor('off', false);
  await none.start();
  none.open();
  await none.choose('shiftScene', 'dirt');
  none.play(1);
  assert.deepEqual([none.works.length, phoneSound.count, none.made.video.muted], [0, 0, false]);
});

test('a movie starts with the smoke the garage shows, takes the new one when the place is changed, and keeps a choice made after', () => {
  const { editor, made, drawn, viewer } = openShiftEditor();
  // On a track of earth the garage raises dust, and so does the movie from its first picture.
  viewer.smokeKind = 'dust';
  editor.open('blob:drive', 0, false);
  const smoke = made.all.find(part => part.name === 'shiftSmoke');
  assert.deepEqual([smoke.value, drawn.at(-1).smoke], ['dust', 'dust']);
  // What is chosen here is kept when the movie is opened again in the same place.
  smoke.value = 'none';
  smoke.onchange();
  made.shiftBack.onclick();
  editor.open('blob:drive', 0, false);
  assert.deepEqual([smoke.value, drawn.at(-1).smoke], ['none', false]);
  // Changing the place from here changes the garage, and with it the smoke.
  made.shiftKindSolid.onclick();
  const scene = made.all.find(node => node.parentElement === made.shiftScene.parentElement && node.tag === 'select');
  made.garage.onchange = function ({ target }) { viewer.smokeKind = target.value === 'dirt' ? 'dust' : 'white'; };
  scene.value = 'wood';
  scene.onchange();
  assert.deepEqual([smoke.value, drawn.at(-1).smoke], ['white', 'white']);
  // So does changing it in the garage before coming back.
  made.shiftBack.onclick();
  viewer.smokeKind = 'dust';
  editor.open('blob:drive', 0, false);
  assert.equal(drawn.at(-1).smoke, 'dust');
  // Another drive starts over.
  smoke.value = 'none';
  smoke.onchange();
  made.shiftBack.onclick();
  editor.open('blob:other', 0, false);
  assert.equal(drawn.at(-1).smoke, 'dust');
});

test('a car filmed darkly is not dimmed all the way, and a bright one is left as it was', () => {
  const dimmed = runInNewContext(readPageScripts('perspective.js', 'replay-course.js', 'replay-view.js', 'replay-shift.js') + '\nreplayShiftDimmed');
  // The most a paint is ever brightened is 1.9 times. Dimmed by as much, or by half of that, a dark car came out nearly black.
  const dark = dimmed({ light: 1 / 1.9, vivid: 1 / 1.2 }, 0), bright = dimmed({ light: .98, vivid: 1 }, 0);
  assert.ok(dark.light > .78 && dark.light < .90, `${dark.light}`);
  assert.ok(bright.light > .97 && bright.light <= 1);
  for (let lift = .1; lift <= 1; lift += .1) {
    const { light } = dimmed({ light: 1 / 1.9, vivid: 1 }, lift);
    assert.ok(light > dark.light && light < 1);
  }
  assert.equal(dimmed(null, 0), null);
});

test('a gliding lens leaves each camera where it is and arrives where the next one is, going round the car', () => {
  const glide = runInNewContext(readPageScripts('perspective.js','replay-course.js','replay-view.js','replay-shift.js') +
    '\n({replayGlideAt,replayGlideTurns,mixReplayEyes,replayGlideDress,replayShiftShotSpan})');
  // Around each cut and nowhere else: not before the first camera, after the last, or in the middle of a shot.
  const { start, span } = glide.replayShiftShotSpan(course, 1, 4, false);
  assert.equal(glide.replayGlideAt(course, start + span / 2, 4, false), null);
  assert.equal(glide.replayGlideAt(course, 1.01, 4, false), null);
  assert.equal(glide.replayGlideAt(course, 8.99, 4, false), null);
  const middle = glide.replayGlideAt(course, start, 4, false);
  assert.deepEqual([middle.from, middle.to, middle.weight, middle.middle], [0, 1, .5, start]);
  assert.ok(Math.abs(start - middle.start - span * .225) < 1e-9 && Math.abs(middle.end - start - span * .225) < 1e-9);
  // It takes less than half of a short shot, and 1.4 seconds of a long one.
  assert.equal(glide.replayGlideAt(course, start - span * .23, 4, false), null);
  assert.ok(glide.replayGlideAt(course, start - span * .22, 4, false).weight < .01);
  assert.equal(glide.replayGlideAt(course, 5 - .71, 2, false), null);
  assert.ok(glide.replayGlideAt(course, 5 - .69, 2, false));
  // With one camera there is nothing to fly to.
  assert.equal(glide.replayGlideAt(course, 5, 1, false), null);

  const pose = { x: 2, z: 1 };
  const front = { view: 'placed', eye: [5, 1, 1], yaw: Math.PI, pitch: .2, tilt: 0, lens: .8 }, back = { view: 'placed', eye: [-1, 2, 1], yaw: 0, pitch: .4, tilt: 0, lens: .6 };
  const seat = { view: 'cockpit', eye: [1.9, .3, 1], yaw: 0, pitch: .1, tilt: .05, lens: .42 }, head = { view: 'eyes', eye: [2, .28, 1.1], yaw: .3, pitch: 0, tilt: 0, lens: .46 };
  const same = (a, b) => assert.ok([...a.eye, Math.cos(a.yaw), Math.sin(a.yaw), a.pitch, a.tilt, a.lens]
    .every((value, i) => Math.abs(value - [...b.eye, Math.cos(b.yaw), Math.sin(b.yaw), b.pitch, b.tilt, b.lens][i]) < 1e-9));
  for (const [from, to] of [[front, back], [front, seat], [seat, back], [seat, head]]) {
    same(glide.mixReplayEyes(from, to, 0, pose), from);
    same(glide.mixReplayEyes(from, to, 1, pose), to);
  }
  // From in front of the car to behind it the lens keeps its distance and keeps looking at the car: never through it.
  const half = glide.mixReplayEyes(front, back, .5, pose);
  assert.ok(Math.abs(Math.hypot(half.eye[0] - 2, half.eye[2] - 1) - 3) < 1e-9);
  assert.ok(Math.abs(Math.cos(half.yaw - Math.atan2(1 - half.eye[2], 2 - half.eye[0])) - 1) < 1e-9);
  // Between two cameras in the car it goes straight.
  assert.ok(Math.abs(glide.mixReplayEyes(seat, head, .5, pose).eye[0] - 1.95) < 1e-9);

  // The car is drawn as the camera on it shows it while the lens is by that camera, and whole once it is away.
  const dressed = (views, eyes, weight) => glide.replayGlideDress(eyes.map((eye, i) => ({ ...eye, view: views[i] })), glide.mixReplayEyes(...eyes, weight, pose), weight, 1);
  assert.deepEqual({ ...dressed(['placed', 'placed'], [front, back], .5) }, { view: 'placed' });
  assert.deepEqual({ ...dressed(['cockpit', 'placed'], [seat, back], 0) }, { view: 'cockpit' });
  assert.deepEqual({ ...dressed(['cockpit', 'placed'], [seat, back], .9) }, { view: 'placed' });
  assert.deepEqual({ ...dressed(['placed', 'cockpit'], [back, seat], .1) }, { view: 'placed' });
  assert.deepEqual({ ...dressed(['placed', 'cockpit'], [back, seat], 1) }, { view: 'cockpit' });
  const changing = dressed(['cockpit', 'eyes'], [seat, head], .5);
  assert.deepEqual([changing.view, changing.over, Math.round(changing.share * 1e9) / 1e9], ['cockpit', 'eyes', .5]);
  assert.deepEqual({ ...dressed(['cockpit', 'cockpit'], [seat, seat], .5) }, { view: 'cockpit' });
});

test('a lens between two cameras on opposite sides of the car keeps to the way round it set out on', () => {
  const glide = runInNewContext(readPageScripts('perspective.js','replay-course.js','replay-view.js','replay-shift.js') +
    '\n({replayGlideTurns,mixReplayEyes})');
  const pose = { x: 2, z: 1 };
  // `side` is where the camera stands around the car, and `aside` how far it looks from straight outward.
  const eye = (side, aside, away = 3, view = 'placed') => ({ view, eye: [pose.x + away * Math.cos(side), 1, pose.z + away * Math.sin(side)], yaw: side + aside, pitch: .2, tilt: 0, lens: .8 });
  const moved = (a, b) => Math.hypot(...a.eye.map((value, i) => value - b.eye[i]));
  const turned = (a, b) => Math.abs(Math.atan2(Math.sin(a.yaw - b.yaw), Math.cos(a.yaw - b.yaw)));
  const small = .01, from = eye(.4, Math.PI);
  // One moment later the far camera has come past the opposite side, or looks past the opposite way.
  for (const [before, after] of [
    [eye(.4 + Math.PI - small, Math.PI), eye(.4 + Math.PI + small, Math.PI)],
    [eye(1, small), eye(1, -small)],
  ]) {
    const way = glide.replayGlideTurns(from, before, pose);
    for (const weight of [.2, .5, .8]) {
      const a = glide.mixReplayEyes(from, before, weight, pose, glide.replayGlideTurns(from, before, pose, way));
      const b = glide.mixReplayEyes(from, after, weight, pose, glide.replayGlideTurns(from, after, pose, way));
      assert.ok(moved(a, b) < .1 && turned(a, b) < .1, `${moved(a, b)} and ${turned(a, b)} at ${weight}`);
    }
  }
  // Two cameras on the car, one looking ahead and one back.
  const seat = eye(0, 0, .1, 'cockpit'), back = eye(.5, Math.PI - .5 - small, .1, 'rear'), past = eye(.5, Math.PI - .5 + small, .1, 'rear');
  const way = glide.replayGlideTurns(seat, back, pose);
  assert.ok(turned(glide.mixReplayEyes(seat, back, .5, pose, way),
    glide.mixReplayEyes(seat, past, .5, pose, glide.replayGlideTurns(seat, past, pose, way))) < .1);
});

test('a flight that looks back across a moment the car was lost starts again on the far side of it', () => {
  const { replayGlideMoments } = runInNewContext(readPageScripts('perspective.js', 'replay-course.js', 'replay-view.js', 'replay-shift.js') + '\n({ replayGlideMoments })');
  const lost = { points: [0, 4.9, 5.4, 6].map(t => ({ t })) };
  // The car was found again at 4.9. A cut at 5.2 hands its turns back no further than that.
  const back = [...replayGlideMoments(lost, 5.2, 4.85)];
  assert.equal(back.length, 1);
  assert.ok(Math.abs(back[0] - 4.9) < 1e-5 && back[0] < 4.9);
  // Ahead of a cut at 4.5 they start where it is found.
  assert.deepEqual([...replayGlideMoments(lost, 4.5, 5.15)].map(t => +t.toFixed(3)), [4.9, 5, 5.1]);
  // With the car in sight all the way they go from the cut in steps.
  assert.deepEqual([...replayGlideMoments(lost, 5.6, 5.85)].map(t => +t.toFixed(3)), [5.6, 5.7, 5.8]);
});

const placed = runInNewContext(readPageScripts('perspective.js', 'replay-course.js', 'replay-view.js', 'replay-shift.js') +
  '\n({ replayPlaceAt, replayShiftAt, replayShiftShot, replayShiftCamera, replayShiftPassage, planShiftTour, replayTourAt, replayLensBack, spreadReplayPlace })');

test('the chosen place comes once the real car is gone, and is there for every camera', () => {
  for (const long of [3, 12, 40, 90]) {
    const drive = { ...course, points: [{ t: .5, x: 1, z: 0, heading: 0 }, { t: .5 + long, x: 0, z: 1, heading: 0 }], duration: long + 1 };
    let last = 0, between = 0;
    for (let i = 0; i <= 600; i++) {
      const time = .5 + long * i / 1200, share = placed.replayPlaceAt(drive, time), { mix, lift } = placed.replayShiftAt(drive, time);
      if (share > 0) assert.ok(mix === 1 && lift > 0, `${long} ${time}: the lens stands still on the footage`);
      if (placed.replayShiftShot(drive, time, 3, true) >= 0) assert.equal(share, 1);
      assert.ok(share >= last - 1e-12);
      // It goes the way it came.
      assert.ok(Math.abs(placed.replayPlaceAt(drive, 1 + long - time) - share) < 1e-9);
      if (share > 0 && share < 1) between++;
      last = share;
    }
    assert.ok(last === 1 && between > 20);
  }
});

test('the place spreads from the car without an edge that could cut through a sign', () => {
  const spread = share => {
    const stops = [];
    let over;
    const pen = { canvas: { width: 1280, height: 720 }, save() {}, restore() {}, fillRect() { over = this.globalCompositeOperation; },
      createRadialGradient: (...given) => { assert.deepEqual(given.slice(0, 2), [300, 500]); return { addColorStop: (at, color) => stops.push(Number(color.match(/([\d.]+)\)$/)[1])) }; } };
    placed.spreadReplayPlace(pen, 300, 500, share);
    assert.equal(over, 'destination-in');
    return stops;
  };
  assert.ok(spread(1).every(value => value === 1));
  assert.ok(spread(0).every(value => value === 0));
  for (const share of [.2, .5, .8]) {
    const stops = spread(share);
    // The car first, the far corner last, and from one ring to the next never more than a little.
    stops.forEach((value, i) => assert.ok(!i || (value <= stops[i - 1] && stops[i - 1] - value < .2), `${share}: ${stops}`));
    assert.ok(stops[0] > stops.at(-1));
  }
});

test('a place is told where the eye is while the lens is between the one that filmed and its own', () => {
  const guide = api.groundGuideForTilt(640, 360, 38), drive = { ...course, projection: api.createGroundProjection(guide.corners, guide.ratio, guide.eye) };
  for (const lift of [0, .2, .5, .9]) {
    const { camera, seen } = placed.replayShiftCamera(drive, 5, 640, 360, { mix: 1, lift, orbit: .1 }, 1);
    assert.ok(camera(...seen).every(value => Math.abs(value) < 1e-9), `${lift}: ${camera(...seen)}`);
    assert.ok(seen[1] > 0);
  }
  // A lens that only turns is handed on as it is, so that the places are drawn as they were.
  const steps = [[1, 0, 0], [0, 0, 1], [0, 1, 0]];
  placed.replayLensBack(...steps).forEach((row, i) => assert.equal(row, steps[i]));
});

test('the movie with footage goes to any place of the garage and back where that is chosen, and stays where it was filmed until then', async () => {
  const { editor, made, drawn, exported } = openShiftEditor();
  editor.open('blob:drive', 0, false);
  made.shiftKindShift.onclick();
  const row = made.shiftPlace.parentElement, place = made.all.find(node => node.parentElement === row && node.tag === 'select');
  const floorRow = made.replayFloor.parentElement;
  assert.deepEqual([row.hidden, place.value, floorRow.hidden, 'place' in drawn.at(-1)], [false, 'video', true, false]);
  assert.deepEqual(made.all.filter(node => node.parentElement === place).map(({ value, key }) => [value, key]),
    [['video', 'shiftPlaceFilmed'], ['loft', 'replayGarageLoft'], ['wood', 'replayGarageWood'], ['dirt', 'replayBackdropDirt']]);
  // The garage is in the one that is picked already, so nothing is built anew. A still movie goes to where it is seen.
  made.video.pause();
  place.value = 'loft';
  place.onchange();
  assert.deepEqual([made.garage.chosen, drawn.at(-1).place, drawn.at(-1).surroundings, made.video.currentTime, floorRow.hidden], [undefined, true, 'video', 3, false]);
  place.value = 'wood';
  place.onchange();
  assert.deepEqual([made.garage.value, made.garage.chosen, drawn.at(-1).place], ['wood', 'wood', true]);
  // 3D alone is in the same place, and knows nothing of going there.
  made.shiftKindSolid.onclick();
  assert.deepEqual([row.hidden, 'place' in drawn.at(-1)], [true, false]);
  made.shiftKindShift.onclick();
  assert.equal(place.value, 'wood');
  await made.shiftMake.onclick();
  assert.equal(exported.at(-1).place, true);
  // Back to the filmed place the garage is left as it is, and another drive starts there.
  place.value = 'video';
  place.onchange();
  assert.deepEqual([made.garage.value, 'place' in drawn.at(-1), floorRow.hidden], ['wood', false, true]);
  place.value = 'loft';
  place.onchange();
  // Where the garage goes to another place from 3D alone, or from outside, the movie with footage was told nothing of it.
  const scene = made.all.find(node => node.parentElement === made.shiftScene.parentElement && node.tag === 'select');
  for (const way of [['wood'], ['video', 'wood'], ['video', 'loft']]) {
    made.shiftKindSolid.onclick();
    for (const name of way) { scene.value = name; scene.onchange(); }
    made.shiftKindShift.onclick();
    assert.deepEqual([place.value, 'place' in drawn.at(-1), floorRow.hidden], ['video', false, true], way.join());
    place.value = 'loft';
    place.onchange();
    assert.deepEqual([made.garage.value, drawn.at(-1).place], ['loft', true]);
  }
  made.garage.value = 'wood';
  editor.open('blob:drive', 0, false);
  assert.deepEqual([place.value, 'place' in drawn.at(-1)], ['video', false]);
  place.value = 'loft';
  place.onchange();
  editor.open('blob:other', 0, false);
  assert.deepEqual([place.value, 'place' in drawn.at(-1)], ['video', false]);
});

test('the dust that comes with a track of earth is not laid over the footage, unless it is asked for', () => {
  const { editor, made, drawn, viewer } = openShiftEditor();
  made.garage.onchange = function ({ target }) { viewer.smokeKind = target.value === 'dirt' ? 'dust' : 'white'; };
  editor.open('blob:drive', 0, false);
  made.shiftKindShift.onclick();
  const place = made.all.find(node => node.parentElement === made.shiftPlace.parentElement && node.tag === 'select'), smoke = made.all.find(part => part.name === 'shiftSmoke');
  place.value = 'dirt';
  place.onchange();
  assert.deepEqual([smoke.value, drawn.at(-1).smoke], ['white', 'white']);
  smoke.value = 'dust';
  smoke.onchange();
  assert.deepEqual([smoke.value, drawn.at(-1).smoke], ['dust', 'dust']);
  // 3D alone on the same earth raises its dust from the start, as ever.
  const other = openShiftEditor();
  other.viewer.smokeKind = 'dust';
  other.made.garage.value = 'dirt';
  other.editor.open('blob:drive', 0, false);
  assert.equal(other.drawn.at(-1).smoke, 'dust');
});

// A drive in a figure of 9 by 5 cars, or 5 by 9, which has the garage around it turned, filmed at `tilt` degrees with the car as `share` of the picture's width.
function filmedFrom(tilt, share, direction, [wide, deep] = [4.5, 2.5], [width, height] = [1280, 720]) {
  const guide = api.groundGuideForTilt(width, height, tilt, direction);
  const projection = api.createGroundProjection(guide.corners, guide.ratio, guide.eye), middle = projection.toGround(width / 2, height / 2);
  // As long on the floor as it is in the middle of the picture.
  const a = projection.toGround(width / 2 - 20, height / 2), b = projection.toGround(width / 2 + 20, height / 2), carLength = Math.hypot(a.x - b.x, a.y - b.y) / 40 * share * width;
  return { width, height, course: { origin: middle, carLength, projection, duration: 30,
    points: Array.from({ length: 901 }, (_, i) => ({ t: i / 30, x: wide * Math.cos(i / 40), z: deep * Math.sin(i / 40), heading: i / 40 + Math.PI / 2 })) } };
}

test('a lens that comes in through the ceiling or a wall sees the floor all the way, and the room is whole for any other', () => {
  const garages = openGarages();
  for (const kind of ['loft', 'wood']) for (const [tilt, share, direction = 0, size] of [[0, .04], [65, .035], [65, .035, 180], [65, .015, 180], [75, .05], [72, .045, 0, [2.5, 4.5]]]) {
    const { width, height, course: drive } = filmedFrom(tilt, share, direction, size), { from } = garages.look(drive, kind), focal = width * .9;
    let outside = false;
    for (let time = 0; time <= 30; time += .25) {
      const part = placed.replayPlaceAt(drive, time);
      if (!part || part === 1) continue;
      const { camera, seen } = placed.replayShiftCamera(drive, time, width, height, placed.replayShiftAt(drive, time), 1);
      const way = placed.replayShiftPassage(drive, time, width, height, 1);
      // The course, as much of it as is in the picture.
      const spots = drive.points.filter((_, i) => i % 9 === 0 && i < 260).map(({ x, z }) => [x, .01, z]).filter(spot => {
        const [x, y, z] = camera(...spot);
        return z > 0 && Math.abs(x) * focal < z * width / 2 && Math.abs(y) * focal < z * height / 2;
      });
      const hidden = hiddenFrom(seen, spots, from(camera, focal, seen, way));
      assert.ok(hidden === 0, `${kind} ${tilt} ${share} ${direction}, ${time.toFixed(2)} s: ${hidden} of ${spots.length} hidden from ${seen.map(v => v.toFixed(1))}`);
      outside ||= hiddenFrom(seen, spots, from(camera, focal, seen, null)) > spots.length * .5;
    }
    // In the whole room, as every other camera has it, something stood before the course.
    assert.ok(outside, `${kind} ${tilt} ${share} ${direction}`);
  }
});

test('what a lens has come in past comes up once and softly, goes the same way, and is the same whichever moment was drawn before', () => {
  const garages = openGarages(), tall = [720, 1280];
  let soft = 0;
  // Filmed from where the way in leads out of the reach of one wall and into that of another.
  for (const kind of ['loft', 'wood']) for (const [tilt, share, direction, frame] of [[75, .06, 180, tall], [70, .06, 180, tall], [0, .05, 0, tall], [75, .03, 180]]) {
    const { width, height, course: drive } = filmedFrom(tilt, share, direction, undefined, frame), { paint, room } = garages.look(drive, kind), faces = new Map(), sets = new Map();
    const middle = [(room.left + room.right) / 2, (room.far + room.close) / 2];
    // How much of each face is in the picture, for a lens with the eye it has at `time`, but all of the room in sight.
    const look = time => {
      const lens = placed.replayShiftCamera(drive, time, width, height, placed.replayShiftAt(drive, time), 1);
      const pictures = paint((x, y, z) => [x - middle[0], z - middle[1], 400 - y], 1, lens.seen ?? [lens.eyeX, lens.eyeHeight, lens.eyeZ], lens.seen ? placed.replayShiftPassage(drive, time, width, height, 1) : null);
      const there = pictures.map(({ alpha, drawn }) => {
        const key = drawn.map(({ name, from, count }) => `${name} ${from} ${count}`).join();
        if (!sets.has(key)) sets.set(key, new Set(drawn.flatMap(({ name, from, count }) => Array.from({ length: count }, (_, i) => `${name} ${from + i}`).map(face => faces.get(face) ?? (faces.set(face, faces.size), faces.size - 1)))));
        return { alpha, set: sets.get(key), key };
      });
      const sign = there.map(({ alpha, key }) => `${alpha} ${key}`).join(';');
      return { sign, shares: () => Array.from({ length: faces.size }, (_, i) => there.reduce((sum, { alpha, set }) => sum * (1 - alpha) + (set.has(i) ? alpha : 0), 0)) };
    };
    // All of the room first, so that every face has its number.
    look(15);
    for (const out of [false, true]) {
      const signs = [], times = [];
      for (let i = Math.round(.19 * 900); i <= Math.round(.33 * 900) + 1; i++) times.push(out ? 30 - i / 30 : i / 30);
      let last = null, was = null, least = 1;
      for (const time of times) {
        const { sign, shares } = look(time);
        signs.push(sign);
        if (sign === last) continue;
        const now = shares();
        least = now.reduce((a, b) => Math.min(a, b), least);
        soft += now.some(value => value > .01 && value < .99);
        for (const [i, before] of was?.entries() ?? []) assert.ok(now[i] - before > -1e-9 && now[i] - before < .07, `${kind} ${tilt} ${share} ${width}, ${time.toFixed(2)} s: face ${i} from ${before} to ${now[i]}`);
        [last, was] = [sign, now];
      }
      assert.ok(least === 0 && was.every(value => value > .999), `${kind} ${tilt} ${share} ${width}`);
      for (const i of [100, 3, 60, 127, 31, 90]) assert.equal(look(times[i]).sign, signs[i]);
    }
  }
  assert.ok(soft > 100);
});

test('the way of the lens into a place is the one it takes, with the tour that leaves it as well', () => {
  const { width, height, course: drive } = filmedFrom(65, .035, 0), plan = placed.planShiftTour(drive);
  for (const tour of [null, plan]) for (const time of [7, 23]) {
    const way = placed.replayShiftPassage(drive, time, width, height, 1, tour);
    assert.ok(way.eyes.length > 50 && Math.abs(way.at - 7) < 1e-9);
    for (const { in: into, eye } of way.eyes) {
      const at = time > 15 ? 30 - into : into, { seen } = placed.replayShiftCamera(drive, at, width, height, { ...placed.replayShiftAt(drive, at), tour: tour && placed.replayTourAt(tour, at) }, 1);
      assert.deepEqual([...eye], [...seen]);
    }
  }
  const last = tour => [...placed.replayShiftPassage(drive, 7, width, height, 1, tour).eyes.at(-1).eye];
  assert.notDeepEqual(last(plan), last(null));
});

test('what a lens comes in past is there as a whole or not at all, and the pit mat is there all the time', () => {
  const garages = openGarages(), { course } = filmedFrom(30, .06);
  // The mat gives way to the filmed floor by up to 23 steps.
  for (const kind of ['loft', 'wood']) for (let steps = 0; steps < 23; steps += kind === 'loft' ? 2 : 7) {
    const { room, drawn, facesOf } = garages.look(course, kind, steps), middle = [(room.left + room.right) / 2, (room.far + room.close) / 2];
    // From so far off that every batch is in the picture.
    const see = (eye, arriving = true) => drawn((x, y, z) => [x - middle[0], z - middle[1], 400 - y], 1, eye, arriving);
    // Faces that meet at a corner are of one piece. What goes from one wall to another is the shell of the room.
    const all = facesOf(see([middle[0], 3, middle[1]], null)), parent = all.map((_, i) => i), corners = new Map();
    const root = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    all.forEach((face, i) => face.corners.forEach(corner => {
      const key = `${face.name.split(' ')[0]} ${corner.map(v => v.toFixed(3))}`;
      if (corners.has(key)) parent[root(i)] = root(corners.get(key));
      else corners.set(key, i);
    }));
    const pieces = new Map();
    all.forEach((face, i) => pieces.set(root(i), [...pieces.get(root(i)) ?? [], face]));
    const whole = [...pieces.values()].filter(faces => [[0, room.left], [0, room.right], [2, room.far], [2, room.close]].filter(([k, at]) => faces.some(face => face.corners.some(p => Math.abs(p[k] - at) < .01))).length < 2);
    const { bench } = room, mat = whole.filter(faces => faces.length === 2 && faces.every(face => face.corners.every(([x, y, z]) => Math.abs(y - bench.surface) < .001 && Math.abs(Math.abs(x - bench.x) - bench.radiusX) < .01 && Math.abs(Math.abs(z - bench.z) - bench.radiusZ) < .01)));
    assert.equal(mat.length, 1);
    // Few are the ways in which the room is drawn, however many places it is seen from.
    const known = new Set();
    let least = Infinity;
    for (let off = -4; off < 16; off += .5) for (const eye of [[room.left + off, 6, middle[1]], [room.right - off, 6, middle[1]], [middle[0], 6, room.far + off], [middle[0], 6, room.close - off], [middle[0], 20 - off, middle[1]], [room.left + off, 20 - off, room.close - off]]) {
      const ranges = see(eye), key = ranges.map(({ name, from, count }) => `${name} ${from} ${count}`).join();
      if (known.has(key)) continue;
      known.add(key);
      const there = new Set(ranges.flatMap(({ name, from, count }) => Array.from({ length: count }, (_, i) => `${name} ${from + i}`)));
      least = Math.min(least, there.size);
      for (const faces of whole) {
        const count = faces.filter(({ name }) => there.has(name)).length;
        assert.ok(count === faces.length || count === 0, `${kind} ${steps}, from ${eye.map(v => v.toFixed(1))}: ${count} of ${faces.length} about ${faces[0].corners[0].map(v => v.toFixed(1))}`);
      }
      assert.ok(mat[0].every(({ name }) => there.has(name)), `${kind} ${steps}, from ${eye}: no mat`);
    }
    assert.ok(least < all.length * .7);
  }
});
