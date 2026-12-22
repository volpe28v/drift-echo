import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { readPageScripts } from '../test-support/page-scripts.mjs';

const api = runInNewContext(readPageScripts('perspective.js','replay-course.js','replay-view.js','replay-shift.js') +
  '\n({groundGuideForTilt,createGroundProjection,replaySourceCamera,replayShiftAt,replayShiftCamera})');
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
