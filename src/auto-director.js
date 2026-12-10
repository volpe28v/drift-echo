const autoZoomHold = 2;
const autoZoomOpeningHold = 8;
const autoZoomWideHold = 2;
const autoZoomRepeatInterval = 7;
const autoZoomMin = 1.5;
const autoZoomMax = 2;
const autoCameraResponse = 8;

function zoomCameraAt(shot, time) {
  // Keep position and velocity continuous when a new tracking sample changes the target.
  const elapsed = Math.max(0, time - shot.cameraAt);
  const decay = Math.exp(-autoCameraResponse * elapsed);
  const dx = shot.x - shot.centerX, dy = shot.y - shot.centerY;
  const moveX = shot.vx + autoCameraResponse * dx;
  const moveY = shot.vy + autoCameraResponse * dy;
  return {
    x: shot.centerX + (dx + moveX * elapsed) * decay,
    y: shot.centerY + (dy + moveY * elapsed) * decay,
    vx: (shot.vx - autoCameraResponse * moveX * elapsed) * decay,
    vy: (shot.vy - autoCameraResponse * moveY * elapsed) * decay,
  };
}

function followCameraAxis(center, velocity, car, carVelocity, size, zoom, carLength) {
  const view = size / zoom;
  const lead = Math.max(-carLength * .7, Math.min(carLength * .7, carVelocity * .13));
  const offset = car + lead - center;
  const distance = Math.max(0, Math.abs(offset) - view * .07);
  // Ease out of the central area so small tracking changes do not move the camera.
  const softness = view * .09;
  const shift = (distance < softness ? distance ** 2 / (2 * softness) : distance - softness / 2) * Math.sign(offset);
  const half = view / 2;
  const target = Math.max(half, Math.min(size - half, center + shift));
  const responseSquared = autoCameraResponse ** 2;
  const damping = 2 * autoCameraResponse * velocity;
  const acceleration = responseSquared * (target - center) - damping;
  const limit = view * 5;
  const limited = Math.max(-limit, Math.min(limit, acceleration));
  return center + (limited + damping) / responseSquared;
}

class AutoDirector {
  constructor(carLength, videoWidth, videoHeight, sharedCamera = false) {
    this.carLength = Math.max(1, carLength);
    this.videoWidth = videoWidth;
    this.videoHeight = videoHeight;
    this.sharedCamera = sharedCamera;
    this.angle = 0;
    this.trail = 0;
    this.length = 0;
    this.ink = 0;
    this.candidateSince = null;
    this.trailStart = null;
    this.zoomMotion = null;
    this.driveStartedAt = null;
    this.zoomCandidate = null;
    this.zoomCarLength = this.carLength;
    this.zoomAngle = 0;
    this.zoomCutsThisDrift = 0;
    this.lastZoomAt = -Infinity;
    this.zoomShot = null;
    this.zoomProposalAt = null;
  }

  update({ t, x, y, drift, zoomValid }, trackingValid, longTrail, apparentLength, canStartZoom) {
    this.zoomProposalAt = null;
    const previous = this.previous;
    this.previous = { t, x, y };
    if (!previous || t - previous.t > .18) {
      this.angle = this.trail = this.length = this.ink = 0;
      this.candidateSince = null;
      this.trailStart = null;
      this.zoomMotion = null;
      this.zoomCandidate = null;
      this.zoomAngle = 0;
      this.zoomCutsThisDrift = 0;
      return;
    }

    const dt = t - previous.t;
    if (dt <= 0) return;
    const displacement = Math.hypot(x - previous.x, y - previous.y);
    const moving = displacement > this.carLength * .45 * dt;
    const coherent = displacement <= this.carLength * Math.max(.55, 15 * dt);

    // Use the angle magnitude so the folded axis stays continuous around 90 degrees.
    const degrees = moving ? Math.abs(drift) : 0;
    this.angle += (degrees - this.angle) * (1 - Math.exp(-dt / .065));
    if (this.trailStart === null) {
      if (moving && this.angle >= 24) {
        this.candidateSince ??= t;
        if (t - this.candidateSince >= .075) this.trailStart = this.candidateSince;
      } else {
        this.candidateSince = null;
      }
    }

    // Approach the desired length from its current value, including on re-entry during a fade.
    const active = moving && this.trailStart !== null;
    const angleProgress = active ? Math.max(0, Math.min(1, (this.angle - 15) / 13)) : 0;
    const support = angleProgress * angleProgress * (3 - 2 * angleProgress);
    const targetLength = 1.25 * support;
    const targetAlpha = Math.sqrt(support);
    const targetInk = active ? Math.max(0, Math.min(1, (this.angle - 29) / 18)) : 0;
    const lengthTime = targetLength > this.length ? .62 : .46;
    const alphaTime = targetAlpha > this.trail ? .24 : .42;
    this.length += (targetLength - this.length) * (1 - Math.exp(-dt / lengthTime));
    this.trail += (targetAlpha - this.trail) * (1 - Math.exp(-dt / alphaTime));
    this.ink += (targetInk - this.ink) * (1 - Math.exp(-dt / .34));

    if (this.trailStart !== null && support === 0 && this.length < .04 && this.trail < .04) {
      this.trailStart = this.candidateSince = null;
    }
    const tracked = trackingValid && coherent;
    if (tracked && Number.isFinite(apparentLength)) {
      this.zoomCarLength += (apparentLength - this.zoomCarLength) * (1 - Math.exp(-dt / .22));
    }
    const zoomMoving = tracked && displacement > Math.max(9, this.zoomCarLength * .45) * dt;
    const zoomDegrees = zoomMoving ? Math.abs(drift) : 0;
    this.zoomAngle += (zoomDegrees - this.zoomAngle) * (1 - Math.exp(-dt / .065));
    const cameraTracked = tracked && (!this.sharedCamera || zoomValid);
    this.updateZoom(t, x, y, zoomMoving, cameraTracked, zoomDegrees, longTrail, canStartZoom);
  }

  updateZoom(t, x, y, moving, tracked, degrees, hasLongTrail, canStartZoom) {
    const shot = this.zoomShot;
    if (hasLongTrail && shot && t < shot.t + autoZoomHold) {
      const elapsed = t - shot.targetAt;
      const maxStep = this.carLength * Math.min(1.25, Math.max(.55, 15 * elapsed));
      const reacquiring = elapsed > .18;
      if (tracked && elapsed > 0 &&
          (reacquiring || Math.hypot(x - shot.targetX, y - shot.targetY) <= maxStep)) {
        Object.assign(shot, zoomCameraAt(shot, t));
        shot.cameraAt = t;
        const weight = 1 - Math.exp(-elapsed / .12);
        const vx = reacquiring ? 0 : (x - shot.targetX) / elapsed;
        const vy = reacquiring ? 0 : (y - shot.targetY) / elapsed;
        shot.targetVx += (vx - shot.targetVx) * weight;
        shot.targetVy += (vy - shot.targetVy) * weight;
        shot.centerX = followCameraAxis(shot.x, shot.vx, x, shot.targetVx, this.videoWidth, shot.zoom, this.carLength);
        shot.centerY = followCameraAxis(shot.y, shot.vy, y, shot.targetVy, this.videoHeight, shot.zoom, this.carLength);
        shot.targetX = x;
        shot.targetY = y;
        shot.targetAt = t;
      }
    } else {
      this.zoomShot = null;
    }

    if (this.zoomCandidate && (t - this.zoomCandidate.lastAt > .18 || this.zoomAngle < 19)) {
      this.zoomCandidate = null;
      this.zoomCutsThisDrift = 0;
    }
    if (this.zoomMotion && t - this.zoomMotion.lastAt > .14) {
      this.zoomMotion = null;
    }
    if (!moving) return;

    const motion = this.zoomMotion ??= { t, x, y, lastAt: t, confirmed: false };
    motion.lastAt = t;
    const distant = this.zoomCarLength < this.carLength * .72;
    const minTravel = Math.max(3, this.zoomCarLength * .48);
    if (t - motion.t >= .32 && Math.hypot(x - motion.x, y - motion.y) >= minTravel) {
      motion.confirmed = true;
      this.driveStartedAt ??= motion.t;
    }
    if (!hasLongTrail || !motion.confirmed || this.zoomAngle < (distant ? 23 : 25)) return;
    const candidate = this.zoomCandidate ??= { t, lastAt: t, wait: .04 + Math.random() * .12 };
    candidate.lastAt = t;
    const sinceZoom = t - this.lastZoomAt;
    if (!canStartZoom || t - this.driveStartedAt < autoZoomOpeningHold || sinceZoom < autoZoomHold + autoZoomWideHold) return;
    if (this.zoomCutsThisDrift >= 2) return;
    // A steady drift can earn a cut before the trail has stretched far enough in screen pixels.
    const steady = t - candidate.t >= candidate.wait + (distant ? .10 : .20) &&
      degrees >= (distant ? 22 : 24);
    const firstCut = this.zoomCutsThisDrift === 0 &&
      (steady || (t - candidate.t >= candidate.wait && hasLongTrail(t)));
    const repeatCut = this.zoomCutsThisDrift === 1 && sinceZoom >= autoZoomRepeatInterval &&
      steady && this.zoomAngle >= 28;
    if (!firstCut && !repeatCut) return;

    if (this.sharedCamera) {
      if (tracked) this.zoomProposalAt = t;
    } else {
      this.startZoom(t, x, y);
    }
  }

  startZoom(t, x, y, targetAt = t) {
    const cropCenter = (position, size, zoom) => {
      const half = size / (2 * zoom);
      return Math.max(half, Math.min(size - half, position));
    };
    const zoom = autoZoomMin + Math.random() * (autoZoomMax - autoZoomMin);
    const centerX = cropCenter(x, this.videoWidth, zoom);
    const centerY = cropCenter(y, this.videoHeight, zoom);
    this.zoomShot = {
      t, zoom, x: centerX, y: centerY, centerX, centerY, vx: 0, vy: 0,
      cameraAt: t, targetX: x, targetY: y, targetAt, targetVx: 0, targetVy: 0,
    };
    this.zoomProposalAt = null;
    this.lastZoomAt = t;
    this.zoomCutsThisDrift++;
  }

  viewport(time, width, height) {
    const shot = this.zoomShot;
    if (!shot || time < shot.t || time >= shot.t + autoZoomHold) return null;
    const { zoom } = shot;
    const cropWidth = width / zoom, cropHeight = height / zoom;
    const camera = zoomCameraAt(shot, time);
    return {
      zoom,
      x: Math.max(0, Math.min(width - cropWidth, camera.x - cropWidth / 2)),
      y: Math.max(0, Math.min(height - cropHeight, camera.y - cropHeight / 2)),
    };
  }

  frame(time) {
    if (!this.previous) return { distance: 0, alpha: 0, since: 0, ink: 0 };
    const age = Math.max(0, time - this.previous.t - .055);
    return {
      distance: this.length * this.carLength * Math.exp(-age / .46),
      alpha: this.trail * Math.exp(-age / .42),
      since: this.trailStart ?? 0,
      ink: this.ink,
    };
  }
}

function smokeOrigin(samples, length) {
  const current = samples.at(-1);
  const target = current.pathDistance - length * .34;
  for (let i = samples.length - 2; i >= 0; i--) {
    const before = samples[i], after = samples[i + 1];
    const elapsed = after.t - before.t;
    const distance = after.pathDistance - before.pathDistance;
    if (current.t - before.t > .65 || elapsed <= 0 || elapsed > .18 ||
        distance > length * Math.max(.55, 15 * elapsed)) return null;
    if (before.pathDistance > target || distance === 0) continue;

    // Interpolate along the recorded line instead of inferring a rear axle from the body axis.
    const fraction = (target - before.pathDistance) / distance;
    const x = before.x + (after.x - before.x) * fraction;
    const y = before.y + (after.y - before.y) * fraction;
    const dx = current.x - x, dy = current.y - y;
    const span = Math.hypot(dx, dy);
    if (span < length * .10) return null;
    return { x, y, forwardX: dx / span, forwardY: dy / span };
  }
  return null;
}

class DriftSmoke {
  constructor() {
    this.puffs = [];
    this.lastTime = null;
    this.density = 0;
    this.nextPuffAt = 0;
    this.seed = 8233;
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  update(samples, angle, length, tracked, enabled, amount = 1, startAngle = 14) {
    const { t, vx, vy, speed } = samples.at(-1);
    const elapsed = this.lastTime === null ? 0 : t - this.lastTime;
    this.lastTime = t;
    let remaining = 0;
    for (const puff of this.puffs) {
      if (t - puff.t < puff.life) this.puffs[remaining++] = puff;
    }
    this.puffs.length = remaining;

    const moving = tracked && elapsed > 0 && elapsed <= .18 &&
      speed > Math.max(9, length * .45) && speed * elapsed <= length * Math.max(.55, 15 * elapsed);
    const slip = Math.max(0, Math.min(1, (angle - startAngle) / (48 - startAngle)));
    const target = enabled && moving ? slip * slip * (3 - 2 * slip) : 0;
    // Let emission trail off across dips in drift angle while the car is still moving.
    const fadeTime = target > this.density ? .13 : .42;
    this.density += (target - this.density) * (1 - Math.exp(-Math.max(0, elapsed) / fadeTime));
    if (!enabled || !moving || this.density < .015 || t < this.nextPuffAt) return;

    const origin = smokeOrigin(samples, length);
    if (!origin) return;
    this.nextPuffAt = t + .12 - .076 * this.density;
    const { x, y, forwardX, forwardY } = origin;
    const drag = Math.min(.075, length * .42 / speed);
    const opacity = (.12 + .60 * this.density) * Math.min(1, this.density / .20);
    for (const side of [-1, 1]) {
      if (this.puffs.length >= 48) break;
      const spread = length * (.08 + this.random() * .12) * side;
      this.puffs.push({
        t, x: x - forwardY * length * .10 * side, y: y + forwardX * length * .10 * side,
        vx: vx * drag - forwardX * length * .14 - forwardY * spread,
        vy: vy * drag - forwardY * length * .14 + forwardX * spread,
        life: (1.18 + this.random() * .27) * (1 + (amount - 1) * .18),
        size: length * (.28 + this.random() * .16),
        growth: length * (.65 + this.random() * .28) * (1 + (amount - 1) * .24) * (.70 + .30 * this.density),
        alpha: Math.min(.95, opacity * (.8 + this.random() * .2) * amount),
        texture: Math.floor(this.random() * 3),
      });
    }
  }
}
