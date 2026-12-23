// A round pad to tilt the floor any way. The dot is pushed toward where the floor falls away in the picture,
// and further out for a steeper tilt. It is pushed from anywhere on the pad, as on a trackpad, and goes less far than
// the finger does: a thumb covers the dot, and a degree is too little to place by pointing at it.
const tiltPadLimit = 75;

// The tilt for a place on the pad, which runs from -1 to 1 each way with y down the screen.
// The direction is in degrees, clockwise from straight up the picture.
function tiltFromPad(x, y) {
  const degrees = Math.round(Math.min(1, Math.hypot(x, y)) * tiltPadLimit);
  // The middle is no tilt at all, and has to be easy to come back to.
  if (degrees < 3) return { degrees: 0, direction: 0 };
  let direction = Math.round(Math.atan2(x, -y) * 180 / Math.PI);
  // Straight up, down or sideways is what is mostly wanted, and is hard to hit with a thumb.
  const square = Math.round(direction / 90) * 90;
  if (Math.abs(direction - square) <= 3) direction = square;
  if (direction <= -180) direction += 360;
  return { degrees, direction };
}

function padFromTilt(degrees, direction) {
  const reach = degrees / tiltPadLimit, turn = direction * Math.PI / 180;
  return [reach * Math.sin(turn), -reach * Math.cos(turn)];
}

// The way the floor falls away, to show beside the angle: an arrow where one says it exactly, and otherwise how far
// it is turned to the right or the left of straight up.
function tiltDirectionText(direction) {
  if (direction % 45 === 0) return ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][(direction / 45 % 8 + 8) % 8];
  return uiText(direction > 0 ? 'tiltRight' : 'tiltLeft', Math.abs(direction));
}

// `change` is told the tilt the pad was moved to. The pad shows only what it is given with `show`.
function createTiltPad(canvas, change) {
  const ctx = canvas.getContext('2d');
  const reach = .8, gain = .4;
  let degrees = 0, direction = 0, enabled = false, held = null, at, last;

  function paint() {
    const size = canvas.width, middle = size / 2, radius = middle * reach;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.globalAlpha = enabled ? 1 : .4;
    ctx.beginPath();
    ctx.arc(middle, middle, radius + size * .07, 0, Math.PI * 2);
    ctx.fillStyle = '#1b2129';
    ctx.fill();
    ctx.lineWidth = size / 88;
    ctx.strokeStyle = '#5b6672';
    ctx.stroke();
    // The floor as the correction takes it to lie: a square seen from where the camera is thought to stand.
    const { corners } = groundGuideForTilt(size, size, degrees, direction);
    const shrink = .78, place = ({ x, y }) => [middle + (x - middle) * shrink, middle + (y - middle) * shrink];
    const between = (a, b, share) => ({ x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share });
    ctx.beginPath();
    for (const corner of corners) ctx.lineTo(...place(corner));
    ctx.closePath();
    ctx.fillStyle = 'rgba(72, 214, 138, .16)';
    ctx.fill();
    for (const share of [1 / 3, 2 / 3]) {
      ctx.moveTo(...place(between(corners[0], corners[1], share)));
      ctx.lineTo(...place(between(corners[3], corners[2], share)));
      ctx.moveTo(...place(between(corners[0], corners[3], share)));
      ctx.lineTo(...place(between(corners[1], corners[2], share)));
    }
    ctx.strokeStyle = '#48d68a';
    ctx.stroke();
    const [x, y] = padFromTilt(degrees, direction);
    ctx.beginPath();
    ctx.moveTo(middle, middle);
    ctx.lineTo(middle + x * radius, middle + y * radius);
    ctx.strokeStyle = '#ffcf82';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(middle + x * radius, middle + y * radius, size * .075, 0, Math.PI * 2);
    ctx.fillStyle = '#ffcf82';
    ctx.fill();
    ctx.restore();
  }

  function moveTo(x, y) {
    const next = tiltFromPad(x, y);
    if (next.degrees !== degrees || next.direction !== direction) change(next.degrees, next.direction);
  }
  canvas.onpointerdown = event => {
    if (!enabled || event.button) return;
    held = event.pointerId;
    canvas.setPointerCapture?.(held);
    // Where the dot is, before it is rounded to a degree or drawn to a straight way: a slow push must still add up.
    at = padFromTilt(degrees, direction);
    last = [event.clientX, event.clientY];
  };
  canvas.onpointermove = event => {
    if (held !== event.pointerId) return;
    const radius = canvas.getBoundingClientRect().width / 2 * reach;
    at = at.map((value, i) => value + ([event.clientX, event.clientY][i] - last[i]) / radius * gain);
    const out = Math.max(1, Math.hypot(...at));
    at = at.map(value => value / out);
    last = [event.clientX, event.clientY];
    moveTo(...at);
  };
  canvas.onpointerup = canvas.onpointercancel = event => {
    if (held === event.pointerId) held = null;
  };
  const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  canvas.onkeydown = event => {
    const step = steps[event.key];
    if (!enabled || !step) return;
    event.preventDefault();
    const [x, y] = padFromTilt(degrees, direction);
    // Five degrees for each press.
    moveTo(x + step[0] / 15, y + step[1] / 15);
  };

  paint();
  return {
    show(angle, turn) {
      degrees = angle;
      direction = turn;
      paint();
    },
    enable(on) {
      enabled = on;
      canvas.setAttribute('aria-disabled', String(!on));
      paint();
    },
  };
}
