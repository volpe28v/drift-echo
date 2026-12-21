// The chasing car's paint, apart from any the car ahead wears.
const replayChaserPaint = '#3d4a57';

// How far each view leans into a bend, relative to how far the body rolls out of it.
const replayViewLean = { cockpit: 1, onboard: 1, road: 1, rear: -1, chase: .2 };

// Cameras fixed to the car: their place in car lengths, the downward pitch, and the lens.
// The driver cannot look further back than `reach`, where the opened cabin would show.
// The road view leaves the car out, and the wheel view looks along its right side instead of into the bend.
const replayMounts = {
  cockpit: { along: -.045, up: .32, across: .086, pitch: .19, lens: .405, reach: 100 * replayRadians },
  onboard: { along: .09, up: .34, across: 0, pitch: .15, lens: .61, reach: 95 * replayRadians },
  road: { along: .30, up: .20, across: 0, pitch: .18, lens: .61 },
  wheel: { along: -.78, up: .20, across: .40, pitch: .12, lens: .61, turn: -.24 },
  // Look back along the road just driven, where the smoke hangs, not along the tail of a sliding car.
  rear: { along: -.40, up: .30, across: 0, pitch: .13, lens: .61, back: true },
};

// Follow the direction of travel rather than the nose, so a drifting car shows its angle.
// The camera swings round a beat late, but only by a limited angle so a fast spin cannot leave it behind.
function replayFollowAt(course, time) {
  const pose = replayPoseAt(course, time);
  if (!Number.isFinite(pose.follow)) return pose.heading;
  const earlier = replayPoseAt(course, Math.max(course.points[0].t, time - .25));
  const lag = pose.gap || earlier.gap ? 0 : driftAngleDelta(toDegrees(earlier.follow), toDegrees(pose.follow));
  const body = toDegrees(pose.heading);
  // Limit the angle last, because smoothing and lag also open it up when the body rotates quickly.
  const slide = driftAngleDelta(toDegrees(pose.follow) + 12 * Math.tanh(lag / 12), body);
  return (body + limitReplaySlide(slide)) * replayRadians;
}

// Look toward where the car was a moment ago. The trail bends in a corner, so straight back would miss the smoke.
function replayTrailAt(course, time) {
  const pose = replayPoseAt(course, time);
  // The tail's direction decides only while the car has barely moved.
  let x = -.3 * Math.cos(pose.heading), z = -.3 * Math.sin(pose.heading);
  for (const ago of [.3, .6, .9]) {
    const past = replayPoseAt(course, time - ago);
    x += past.x - pose.x;
    z += past.z - pose.z;
  }
  return Math.atan2(z, x);
}

// A second car chases the first through the same line, as two cars drift in tandem: it takes each place and angle
// a moment after the car ahead, closes up to its door while that one slides deep, and drops back as it straightens.
// Before the car ahead has driven that far, the chaser waits in line behind where it set off.
function replayChaserAt(course, time, carScale) {
  const { points } = course;
  const lead = replayPoseAt(course, time);
  let slide = 0;
  for (const ago of [0, .15, .3, .45]) {
    const past = replayPoseAt(course, time - ago);
    if (Number.isFinite(past.travel)) slide += Math.abs(Math.sin(past.heading - past.travel)) / 4;
  }
  const room = (1.75 - .65 * Math.min(1, slide / .6)) * carScale;
  const behind = lead.distance - room;
  const first = points[0];
  if (behind <= first.distance) {
    const back = first.distance - behind;
    return { ...first, x: first.x - Math.cos(first.heading) * back, z: first.z - Math.sin(first.heading) * back, roll: 0, pitch: 0, at: first.t };
  }
  let low = 0, high = points.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (points[middle].distance <= behind) low = middle;
    else high = middle - 1;
  }
  const from = points[low], to = points[Math.min(points.length - 1, low + 1)];
  const span = to.distance - from.distance;
  const at = span > 0 ? from.t + (to.t - from.t) * (behind - from.distance) / span : from.t;
  return { ...replayPoseAt(course, at), at };
}

function replayCameraAt(course, time, view, orbit, carScale, look, width, height) {
  const pose = replayPoseAt(course, time);
  if (view === 'tandem') {
    // The chaser's driver keeps the eyes on the car ahead, as far as the head turns.
    const rider = replayChaserAt(course, time, carScale);
    const { up, pitch, lens } = replayMounts.onboard;
    // A little behind the driver's seat, so the bonnet stays in the picture while the eyes follow the car ahead.
    const along = -.06 * carScale;
    const eyeX = rider.x + Math.cos(rider.heading) * along, eyeZ = rider.z + Math.sin(rider.heading) * along;
    const toward = mixReplayAngle(rider.heading, Math.atan2(pose.z - eyeZ, pose.x - eyeX), 1) - rider.heading;
    const glance = Math.max(-1.1, Math.min(1.1, toward * .85 + (look ? look.yaw : 0)));
    return { ...aimedReplayCamera(pose, eyeX, up * carScale, eyeZ, rider.heading + glance, pitch + (look ? look.pitch : 0),
      -(rider.roll ?? 0), lens * Math.max(width, height * 1.1)), rider };
  }
  if (view === 'placed') {
    const { eye: [x, y, z], yaw, pitch, tilt, lens } = orbit;
    return aimedReplayCamera(pose, x, y, z, yaw, pitch, tilt, lens * Math.max(width, height * 1.1));
  }
  const mount = replayMounts[view];
  const free = view === 'orbit';
  const follow = mount ? pose.heading : replayFollowAt(course, time);
  const earlier = mount ? pose : replayPoseAt(course, time - .15);
  const anchor = pose.gap || earlier.gap || Math.hypot(pose.x - earlier.x, pose.z - earlier.z) > 1.5 ? pose : earlier;
  // Trail the car along the viewing direction and drop back a little with speed.
  const offset = mount ? mount.along * carScale : -2.45 - Math.hypot(pose.x - anchor.x, pose.z - anchor.z);
  const aside = mount ? mount.across * carScale : 0;
  const orbitDistance = free ? 3.35 * Math.cos(orbit.pitch) : 0;
  const eyeX = free ? pose.x - Math.cos(orbit.yaw) * orbitDistance : pose.x + Math.cos(follow) * offset - Math.sin(follow) * aside;
  const eyeZ = free ? pose.z - Math.sin(orbit.yaw) * orbitDistance : pose.z + Math.sin(follow) * offset + Math.cos(follow) * aside;
  const ahead = mount?.back ? replayTrailAt(course, time)
    : mount && mount.turn === undefined ? pose.gaze ?? follow : follow + (mount?.turn ?? 0);
  const glance = mixReplayAngle(follow, ahead, 1) - follow + (mount && look ? look.yaw : 0);
  const reachable = mount?.reach ?? Infinity;
  const yaw = free ? orbit.yaw : follow + Math.max(-reachable, Math.min(reachable, glance));
  // Preserve the bonnet framing on wide phones without affecting the chase or cutaway cameras.
  const driver = view === 'onboard' && look;
  const eyeHeight = free ? .17 + 3.35 * Math.sin(orbit.pitch) : mount ? (driver ? .325 : mount.up) * carScale : 1.16;
  const tilt = -(pose.roll ?? 0) * (replayViewLean[view] ?? 0);
  const pitch = free ? orbit.pitch : mount ? mount.pitch + (look ? look.pitch : 0) : .33;
  // A portrait video keeps a similar lens instead of shrinking the road into a strip.
  const frameWidth = driver || view === 'cockpit' ? Math.min(width, height * 1.95) : width;
  const focal = mount ? mount.lens * Math.max(frameWidth, height * 1.1) : width * .77;
  return aimedReplayCamera(pose, eyeX, eyeHeight, eyeZ, yaw, pitch, tilt, focal);
}

function aimedReplayCamera(pose, eyeX, eyeHeight, eyeZ, yaw, pitch, tilt, focal) {
  const forwardX = Math.cos(yaw), forwardZ = Math.sin(yaw);
  const tiltCos = Math.cos(tilt), tiltSin = Math.sin(tilt);
  const pitchCos = Math.cos(pitch), pitchSin = Math.sin(pitch);
  function camera(x, y, z) {
    const dx = x - eyeX, dz = z - eyeZ, dy = y - eyeHeight;
    const ahead = dx * forwardX + dz * forwardZ;
    const across = dz * forwardX - dx * forwardZ, up = dy * pitchCos + ahead * pitchSin;
    return [across * tiltCos + up * tiltSin, up * tiltCos - across * tiltSin, ahead * pitchCos - dy * pitchSin];
  }
  return { camera, pose, eyeX, eyeHeight, eyeZ, yaw, tilt, tiltCos, tiltSin, pitch, focal };
}

// The floor averages the views at each of the `exposures`, in seconds around `time`, like an open shutter.
// `chased` adds the second car that follows the first. Otherwise it stands where it is `parked`.
// `flown` leaves the garage's drone out of the picture, because the view is the drone's.
function drawDriveReplay(ctx, course, time, view, { orbit, floor, carScale = 1, car = null, smoke = null, look = null, backdrop = null,
  exposures = [0], lights = false, chased = false, parked = null, flown = false } = {}) {
  const { width, height } = ctx.canvas;
  const near = .12, reach = 34;
  const cameraAt = moment => replayCameraAt(course, moment, view, orbit, carScale, look, width, height);
  const { camera, pose, eyeX, eyeHeight, eyeZ, yaw, tilt, tiltCos, tiltSin, pitch, focal, rider } = cameraAt(time);
  // The car that chases: the one the view rides in, or a second car to watch from outside.
  const chaser = rider ?? (chased ? replayChaserAt(course, time, carScale) : parked ? { ...parked, at: course.points[0].t, still: true } : null);

  function drawPath(vertices, closed) {
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i < vertices.length; i++) {
      const point = vertices[i];
      const previous = vertices[i - 1] ?? (closed ? vertices.at(-1) : point);
      if (previous[2] < near && point[2] < near) continue;
      if (previous[2] < near || point[2] < near) {
        const weight = (near - previous[2]) / (point[2] - previous[2]);
        const x = width / 2 + (previous[0] + (point[0] - previous[0]) * weight) * focal / near;
        const y = height / 2 - (previous[1] + (point[1] - previous[1]) * weight) * focal / near;
        if (drawing) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        drawing = true;
      }
      if (point[2] >= near) {
        const x = width / 2 + point[0] * focal / point[2];
        const y = height / 2 - point[1] * focal / point[2];
        if (drawing) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        drawing = true;
      }
    }
    if (closed) ctx.closePath();
    return drawing;
  }

  function paintSurroundings(blurred) {
    const horizon = Math.max(0, Math.min(height, height / 2 - focal * Math.tan(pitch)));
    ctx.fillStyle = '#ede5d3';
    ctx.fillRect(0, 0, width, height);
    if (blurred) {
      // Wrap the strip once around the horizon so it slides past as the camera turns.
      const span = focal * 2 * Math.PI, rise = focal * Math.tan(pitch);
      const turn = ((yaw / (2 * Math.PI)) % 1 + 1) % 1;
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate(tilt);
      for (let x = -turn * span - span; x < width * 1.5; x += span) {
        ctx.drawImage(blurred.strip, x, -rise - height * 1.2, span + 1, height * 1.2 + 2);
      }
      // Settle the sky into the ground's color just above the horizon so the two meet without an edge.
      const settle = height * .16;
      const fade = ctx.createLinearGradient(0, -rise - settle, 0, -rise);
      fade.addColorStop(0, `rgba(${blurred.ground}, 0)`);
      fade.addColorStop(1, `rgb(${blurred.ground})`);
      ctx.fillStyle = fade;
      ctx.fillRect(-width * 2, -rise - settle, width * 4, settle + 2);
      ctx.restore();
    }
    ctx.fillStyle = blurred ? `rgb(${blurred.ground})` : '#d9cdb6';
    if (tilt) {
      const rise = focal * Math.tan(pitch), reachX = width * 2;
      const horizonAt = x => [width / 2 + x * tiltCos + rise * tiltSin, height / 2 - rise * tiltCos + x * tiltSin];
      ctx.beginPath();
      ctx.moveTo(...horizonAt(-reachX));
      ctx.lineTo(...horizonAt(reachX));
      ctx.lineTo(width * 3, height * 4);
      ctx.lineTo(-width * 3, height * 4);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(0, horizon, width, height - horizon);
    }
  }

  const garage = backdrop?.paintGround?.(ctx, camera, focal, near, [eyeX, eyeHeight, eyeZ]) ? backdrop : null;
  if (!garage) paintSurroundings(backdrop?.strip ? backdrop : null);
  const textured = floor?.paint(ctx, exposures.map(offset => offset ? cameraAt(time + offset).camera : camera), focal, near, reach);
  if (!textured) {
    const grid = 2;
    const gridX = Math.round(eyeX / grid) * grid, gridZ = Math.round(eyeZ / grid) * grid;
    ctx.strokeStyle = '#c1b49b';
    ctx.lineWidth = 1;
    for (let offset = -reach; offset <= reach; offset += grid) {
      const x = gridX + offset, z = gridZ + offset;
      if (drawPath([camera(x, 0, gridZ - reach), camera(x, 0, gridZ + reach)], false)) ctx.stroke();
      if (drawPath([camera(gridX - reach, 0, z), camera(gridX + reach, 0, z)], false)) ctx.stroke();
    }
  }

  const carForwardX = Math.cos(pose.heading), carForwardZ = Math.sin(pose.heading);
  function carPoint([along, y, across]) {
    return camera(pose.x + (carForwardX * along - carForwardZ * across) * carScale, y * carScale,
      pose.z + (carForwardZ * along + carForwardX * across) * carScale);
  }
  const hidden = view === 'road' || view === 'rear';
  if (lights) car?.paintBeams(ctx, carPoint, { focal, near, reach, hidden });
  garage?.paintRoom(ctx, flown);

  const breadthScale = Math.max(.92, Math.min(1.1, course.breadth / .43));
  function paintChaser() {
    // The parked car has no smoke or beams. Skip its entire canvas when it is outside the lens.
    if (chaser.still) {
      const [x,y,z] = camera(chaser.x, .2 * carScale, chaser.z);
      const sx = width/(2*focal), sy = height/(2*focal), r = 1.2 * carScale;
      if (z+r < near || Math.abs(x) > z*sx+r*Math.hypot(1,sx) ||
          Math.abs(y) > z*sy+r*Math.hypot(1,sy)) return;
    }
    const cos = Math.cos(chaser.heading), sin = Math.sin(chaser.heading);
    return car?.paint(ctx, ([along, y, across]) => camera(chaser.x + (cos * along - sin * across * breadthScale) * carScale, y * carScale,
      chaser.z + (sin * along + cos * across * breadthScale) * carScale), {
      focal, near, reach, heading: chaser.heading, paint: replayChaserPaint, steer: chaser.still ? 0 : replaySteerAt(course, chaser.at),
      distance: (chaser.distance ?? 0) / carScale, open: Boolean(rider), hidden: false, roll: chaser.roll ?? 0, pitch: chaser.pitch ?? 0,
      smoke: [], light: garage ? garage.lightAt(chaser.x, chaser.z) : [1, 1, 1], lit: lights && !rider && !chaser.still,
    });
  }
  // Each car is laid over the picture whole, so the farther one goes first. The car the view rides in is always nearest.
  const chaserBeyond = chaser && !rider && camera(chaser.x, 0, chaser.z)[2] > camera(pose.x, 0, pose.z)[2];
  function interior() {
    if (view === 'cockpit') paintCockpit(ctx, carPoint, focal, carScale, course, time);
  }
  if (chaserBeyond) paintChaser();
  if (car?.paint(ctx, ([along, y, across]) => carPoint([along, y, across * breadthScale]), {
    focal, near, reach, heading: pose.heading, paint: course.paint[4], steer: replaySteerAt(course, time),
    distance: (pose.distance ?? 0) / carScale, open: view === 'onboard' || view === 'cockpit', hidden, roll: pose.roll ?? 0, pitch: pose.pitch ?? 0,
    smoke: smoke ? replaySmokeAt(smoke, time, camera, carScale) : [],
    light: garage ? garage.lightAt(pose.x, pose.z) : [1, 1, 1], lit: lights,
  })) {
    if (chaser && !chaserBeyond) paintChaser();
    interior();
    return;
  }

  if (hidden) return;

  // Without WebGL, draw a simple car from sorted flat faces.
  const faces = [];
  function addFace(color, corners) {
    const vertices = corners.map(carPoint);
    if (!vertices.some(point => point[2] >= near)) return;
    faces.push({ color, vertices, depth: vertices.reduce((sum, point) => sum + point[2], 0) / vertices.length });
  }
  function addBody(back, front, base, roof, halfWidth, upperBack, upperFront, upperWidth, colors) {
    const a = [back, base, -halfWidth], b = [front, base, -halfWidth];
    const c = [front, base, halfWidth], d = [back, base, halfWidth];
    const e = [upperBack, roof, -upperWidth], f = [upperFront, roof, -upperWidth];
    const g = [upperFront, roof, upperWidth], h = [upperBack, roof, upperWidth];
    addFace(colors[0], [a, b, f, e]);
    addFace(colors[1], [d, c, g, h]);
    addFace(colors[2], [a, d, h, e]);
    addFace(colors[3], [b, c, g, f]);
    addFace(colors[4], [e, f, g, h]);
  }
  const halfWidth = course.breadth / 2;
  for (const center of [-.31, .31]) {
    for (const side of [-1, 1]) {
      const outer = side * (halfWidth + .012);
      addFace('#252727', Array.from({ length: 10 }, (_, i) => {
        const angle = i * Math.PI / 5;
        return [center + Math.cos(angle) * .112, .113 + Math.sin(angle) * .112, outer];
      }));
    }
  }
  addBody(-.5, .5, .095, .265, halfWidth, -.46, .46, halfWidth * .95,
    course.paint);
  if (view !== 'onboard' && view !== 'cockpit') {
    addBody(-.27, .24, .265, .401, halfWidth * .84, -.17, .10, halfWidth * .66,
      ['#293d3e', '#304746', '#384b4c', '#516c69', course.paint[4]]);
    for (const side of [-1, 1]) {
      const outer = halfWidth * .87 * side, inner = halfWidth * .44 * side;
      addFace('#e67a5e', [[-.495, .139, outer], [-.495, .139, inner], [-.482, .193, inner], [-.482, .193, outer]]);
    }
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const face of faces) {
    ctx.fillStyle = face.color;
    if (drawPath(face.vertices, true)) ctx.fill();
  }
  interior();
}

// Interior coordinates share the car's forward, up and right axes. Clip each
// face before projection so the window frame passes the eye on a side glance.
function paintCockpit(ctx, carPoint, focal, scale, course, time) {
  const cx = ctx.canvas.width / 2, cy = ctx.canvas.height / 2, near = .012 * scale;
  const screen = ([x,y,z]) => [cx + focal*x/z, cy - focal*y/z];
  function face(color, points) {
    const vertices = points.map(carPoint);
    let last = vertices.at(-1);
    ctx.beginPath();
    for (const p of vertices) {
      if ((last[2] < near) !== (p[2] < near)) {
        const k = (near-last[2])/(p[2]-last[2]);
        ctx.lineTo(...screen([last[0]+k*(p[0]-last[0]), last[1]+k*(p[1]-last[1]), near]));
      }
      if (p[2] >= near) ctx.lineTo(...screen(p));
      last = p;
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.save();
  const black = '#101318', trim = '#30363d', amber = '#ffc25d';
  const band = (color, x,y,u,v,w=.215) => face(color,[[x,y,-w],[x,y,w],[u,v,w],[u,v,-w]]);
  band(black,-.3,.402,.059,.402);
  band(trim,.059,.402,.065,.396);
  for (const sign of [-1,1]) {
    const side = (color, points) => face(color,points.map(([x,y,z])=>[x,y,z*sign]));
    side(black,[[-.3,.41,.15],[.065,.41,.15],[.065,.385,.19],[-.3,.385,.19]]);
    side(black,[[.052,.41,.17],[.073,.41,.158],[.23,.212,.196],[.181,.212,.211]]);
    side(trim,[[.055,.405,.17],[.067,.405,.163],[.222,.216,.19],[.193,.216,.2]]);
    side('#171b20',[[-.32,.226,.196],[.24,.226,.196],[.24,0,.196],[-.32,0,.196]]);
    side('#464c52',[[-.32,.229,.211],[.24,.229,.211],[.24,.217,.19],[-.32,.217,.19]]);
    side(black,[[-.32,.402,.16],[-.14,.402,.16],[-.14,.21,.2],[-.32,.21,.2]]);
  }
  band('#383e45',.224,.21,.121,.229);
  band('#24282e',.121,.229,.109,.228);
  band(black,.109,.228,.109,.025);
  band('#aa6136',.108,.216,.108,.214);
  for (const z of [-.149,-.047,-.004,.171]) {
    for(let i=0;i<5;i++) {
      const y=.206-i*.004;
      face(trim,[[.108,y,z-.018],[.108,y,z+.018],[.108,y-.002,z+.018],[.108,y-.002,z-.018]]);
    }
  }
  const axis = replayMounts.cockpit.across;
  const panel = (color,x,y,w,h) => face(color,[[x,y,axis-w],[x,y,axis+w],[x,y-h,axis+w],[x,y-h,axis-w]]);
  panel('#505860',.106,.251,.059,.057);
  panel('#090f14',.105,.249,.057,.055);
  const before = replayPoseAt(course,time-.05), after = replayPoseAt(course,time+.05);
  const speed = before.gap || after.gap ? 0 : Math.hypot(after.x-before.x,after.z-before.z)/(.1*scale);
  // The footage has no physical scale. Report lengths per second, not km/h.
  const origin = carPoint([.104,.219,axis]), right = carPoint([.104,.219,axis+.018]), down = carPoint([.104,.201,axis]);
  if (Math.min(origin[2],right[2],down[2]) > .055*scale) {
    const [x,y]=screen(origin), [a,b]=screen(right), [c,d]=screen(down);
    ctx.save();
    ctx.transform((a-x)/18,(b-y)/18,(c-x)/18,(d-y)/18,x,y);
    ctx.textAlign='center';
    ctx.fillStyle='#f5f9ff';
    ctx.font='bold 20px monospace';
    ctx.fillText(speed.toFixed(1),-10,4);
    ctx.font='bold 7px monospace';
    ctx.fillStyle=amber;
    ctx.fillText('CAR',23,-4);
    ctx.fillText('LEN/S',23,4);
    for(let i=0;i<23;i++) {
      ctx.fillStyle=i>=speed*2 ? '#28333b' : i>17 ? '#ff6041' : amber;
      ctx.fillRect(-45+i*4,-20,3,5);
    }
    ctx.restore();
  }
  // Turn the rim and its centre stripe with the estimated front axle angle.
  const steer = replaySteerAt(course,time)*2.4;
  function wheel(x,y) {
    const u=x*Math.cos(steer)+y*Math.sin(steer), v=y*Math.cos(steer)-x*Math.sin(steer);
    return [.071+v*.28,.209+v,axis+u];
  }
  function rim(color,r1,r2,start=-Math.PI,end=Math.PI,n=56) {
    const arc=(r,i)=>wheel(r*Math.sin(i),r*Math.cos(i));
    const points=[];
    for(let i=0;i<=n;i++) points.push(arc(r1,start+(end-start)*i/n));
    for(let i=n;i>=0;i--) points.push(arc(r2,start+(end-start)*i/n));
    face(color,points);
  }
  for (const angle of [1.45,-1.45,Math.PI]) {
    face('#485058',[[.011,-.72],[.071,-.105],[.071,.105],[.011,.72]].map(([r,t])=>wheel(r*Math.sin(angle+t),r*Math.cos(angle+t))));
  }
  rim('#090a0e',.079,.064);
  rim('#34383e',.077,.067);
  rim('#555960',.076,.074);
  rim(amber,.079,.064,-.049,.049,4);
  rim(black,.019,0,-Math.PI,Math.PI,24);
  rim('#70757b',.016,.015,-Math.PI,Math.PI,24);
  ctx.restore();
}
