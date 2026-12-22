// Keep the lens still through both dissolves. Move only after the real car is gone.
function replayShiftAt(course, time) {
  const start = Math.max(0, course.points[0].t), end = Math.min(course.duration, course.points.at(-1).t);
  const progress = (time - start) / Math.max(.001, end - start);
  const edge = Math.min(progress, 1 - progress);
  const ease = value => {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  };
  return { mix: ease((edge - .09) / .065), lift: ease((edge - .17) / .16),
    orbit: ease((progress - .27) / .46) };
}

// Recover the original ground plane in camera space. The two in-plane axes
// include perspective depth, so floor and car use exactly the same mapping.
function replaySourceCamera(course, width, height) {
  const { origin, projection, carLength } = course;
  const sx = width / (course.sourceWidth || width), sy = height / (course.sourceHeight || height);
  const focal = groundFocalLength(width, height);
  function local(x, z) {
    const u = origin.x + x * carLength, v = origin.y + z * carLength;
    const [a, b, w] = projection ? projection.imagePlane(u, v) : [u, v, 1];
    return [a * sx - width * w / 2, height * w / 2 - b * sy, focal * w];
  }
  const center = local(0, 0);
  const axis = point => point.map((value, i) => value - center[i]);
  const x = axis(local(1, 0)), z = axis(local(0, 1));
  const scale = Math.hypot(...x);
  const up = [x[1]*z[2] - x[2]*z[1], x[2]*z[0] - x[0]*z[2], x[0]*z[1] - x[1]*z[0]];
  const norm = Math.hypot(...up);
  if (!(scale > 0 && norm > 0)) throw new Error('Invalid source camera');
  return (across, height, along) => center.map((value, i) =>
    (value + across*x[i] + along*z[i]) / scale + height*up[i]/norm);
}

function replayShiftCamera(course, time, width, height, shift, size) {
  const { lift, orbit } = shift;
  const pose = replayPoseAt(course, time);
  // Smooth only the camera target. Leave the garage's corrected trajectory intact.
  let x = 0, z = 0, weight = 0;
  for (let i = -4; i <= 4; i++) {
    const point = replayPoseAt(course, time + i / 30);
    if (point.gap) continue;
    const w = 5 - Math.abs(i);
    x += point.x*w;
    z += point.z*w;
    weight += w;
  }
  x = weight ? x/weight : pose.x;
  z = weight ? z/weight : pose.z;
  const yaw = -Math.PI / 2 + 2 * Math.PI * orbit;
  const pitch = 1.25 - .76 * lift;
  const focal = groundFocalLength(width, height);
  const distance = (4.8 - 1.9 * lift) * Math.max(.8, size) * Math.max(1, height / width);
  const radius = distance * Math.cos(pitch);
  const view = aimedReplayCamera(pose, x - radius * Math.cos(yaw), .12*size + distance*Math.sin(pitch),
    z - radius*Math.sin(yaw), yaw, pitch, 0, focal);
  if (lift === 1) return view;
  const source = replaySourceCamera(course, width, height);
  const camera = (a,b,c) => {
    const target = view.camera(a,b,c);
    return source(a,b,c).map((value, i) => value + lift*(target[i]-value));
  };
  return { ...view, camera };
}
