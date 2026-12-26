const autoZoomHold = 2;
const autoZoomOpeningHold = 8;
const autoZoomBetweenCuts = 2;
const autoZoomRepeatFollow = 7;
const autoZoomRepeatStable = .5;
const autoZoomFollow = 1.2;
const autoZoomMin = 1.5;
const autoZoomMax = 2;
const autoCameraResponse = 8;
const autoCameraLostAfter = .7;
const autoTrailHistorySeconds = 9;

class CameraSchedule {
  constructor(duration) {
    const shortClipMargin = duration / 5;
    this.openingUntil = Math.min(autoZoomOpeningHold, shortClipMargin);
    this.endingFrom = duration - Math.min(2, shortClipMargin);
  }

  isWide(time) {
    return time < this.openingUntil || time >= this.endingFrom;
  }

  canStartClose(time) {
    return !this.isWide(time) && time + autoZoomHold <= this.endingFrom;
  }
}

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

function followCameraAxis(center, velocity, car, carVelocity, size, zoom, carLength, deadZone) {
  const view = size / zoom;
  const lead = Math.max(-carLength * .7, Math.min(carLength * .7, carVelocity * .13));
  const offset = car + lead - center;
  const distance = Math.max(0, Math.abs(offset) - view * deadZone);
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

class DriftMotion {
  constructor(carLength) {
    this.carLength = Math.max(1, carLength);
    this.length = this.carLength;
    this.angle = 0;
    this.driveStartedAt = null;
    this.movement = null;
    this.previous = null;
  }

  update({ t, x, y, drift, apparentLength }, trackingValid) {
    const previous = this.previous;
    this.previous = { t, x, y };
    this.elapsed = previous ? t - previous.t : Infinity;
    if (this.elapsed > .18) {
      this.movement = null;
      this.angle = 0;
      return;
    }
    if (this.elapsed <= 0) return;

    const dt = this.elapsed;
    const distance = Math.hypot(x - previous.x, y - previous.y);
    this.moving = distance > this.carLength * .45 * dt;
    this.tracked = trackingValid && distance <= this.carLength * Math.max(.55, 15 * dt);
    if (this.tracked && Number.isFinite(apparentLength)) {
      this.length += (apparentLength - this.length) * (1 - Math.exp(-dt / .22));
    }
    this.movingWithConfidence = this.tracked && distance > Math.max(9, this.length * .45) * dt;
    this.degrees = this.movingWithConfidence && Number.isFinite(drift) ? Math.abs(drift) : 0;
    this.angle += (this.degrees - this.angle) * (1 - Math.exp(-dt / .065));

    if (this.movement && t - this.movement.lastAt > .14) this.movement = null;
    if (!this.movingWithConfidence) return;
    const movement = this.movement ??= { t, x, y, lastAt: t, confirmed: false };
    movement.lastAt = t;
    const minTravel = Math.max(3, this.length * .48);
    if (t - movement.t >= .32 && Math.hypot(x - movement.x, y - movement.y) >= minTravel) {
      movement.confirmed = true;
      this.driveStartedAt ??= movement.t;
    }
  }
}

class AutoDirector {
  constructor(carLength, videoWidth, videoHeight) {
    this.carLength = Math.max(1, carLength);
    this.videoWidth = videoWidth;
    this.videoHeight = videoHeight;
    this.angle = 0;
    this.trail = 0;
    this.length = 0;
    this.ink = 0;
    this.candidateSince = null;
    this.trailStart = null;
    this.zoomCandidate = null;
    this.zoomedDrift = null;
    this.lastZoomAt = -Infinity;
    this.zoomShot = null;
    this.followShot = null;
  }

  update(sample, motion, samples, options) {
    const { t, drift } = sample;
    const { elapsed: dt, moving } = motion;
    this.updateFraming(sample, dt <= .18 && motion.tracked, options.zoomEnabled);
    if (dt > .18) {
      this.angle = this.trail = this.length = this.ink = 0;
      this.candidateSince = null;
      this.trailStart = null;
      this.zoomCandidate = null;
      this.updateDriftCut(t, drift, false);
      return;
    }

    if (dt <= 0) return;

    // Use the angle magnitude so the folded axis stays continuous around 90 degrees.
    const degrees = moving && Number.isFinite(drift) ? Math.abs(drift) : 0;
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
    this.updateZoom(sample, motion, samples, options);
  }

  updateFraming({ t, x, y, zoomValid }, motionTracked, enabled) {
    if (!enabled || (this.zoomShot && t >= this.zoomShot.t + autoZoomHold)) this.zoomShot = null;
    if (!enabled || !(zoomValid || motionTracked) ||
        x < 0 || x >= this.videoWidth || y < 0 || y >= this.videoHeight) return;
    if (this.zoomShot) this.updateCameraShot(this.zoomShot, t, x, y, .07);

    const follow = this.followShot;
    if (follow) {
      // A confirmed position can reframe the car even while its drift angle is still unknown.
      if (t - follow.targetAt > autoCameraLostAfter) this.startFollow(t, x, y);
      else this.updateCameraShot(follow, t, x, y, .02);
    }
  }

  updateZoom({ t, x, y, drift, zoomValid }, motion, samples, { zoomEnabled, canStartZoom }) {
    if (this.zoomCandidate && (t - this.zoomCandidate.lastAt > .18 || motion.angle < 19)) {
      this.zoomCandidate = null;
    }
    const parkedInView = zoomValid && !motion.moving;
    const angleKnown = Number.isFinite(drift);
    this.updateDriftCut(t, parkedInView ? 0 : drift, parkedInView || (angleKnown && motion.movingWithConfidence));
    const distant = motion.length < this.carLength * .72;
    const eligible = angleKnown && motion.movingWithConfidence && zoomEnabled && motion.movement?.confirmed &&
      motion.angle >= (distant ? 23 : 25);
    const previousCut = this.zoomedDrift;
    if (previousCut) {
      if (previousCut.repeatUsed) return;
      const follow = this.followShot;
      const following = zoomEnabled && !this.zoomShot && follow && t - follow.targetAt <= autoCameraLostAfter;
      previousCut.followSince = following ? Math.max(previousCut.followSince ?? t, follow.t) : null;
      const stable = following && eligible && follow.targetAt === t &&
        Math.sign(drift) === previousCut.side && motion.degrees >= (distant ? 22 : 24);
      previousCut.stableSince = stable ? previousCut.stableSince ?? t : null;
      if (canStartZoom && previousCut.followSince !== null && previousCut.stableSince !== null &&
          t - previousCut.followSince >= autoZoomRepeatFollow && t - previousCut.stableSince >= autoZoomRepeatStable) {
        this.startZoom(t, x, y, t, drift);
      }
      return;
    }
    if (!eligible) return;
    const candidate = this.zoomCandidate ??= { t, lastAt: t, wait: .04 + Math.random() * .12 };
    candidate.lastAt = t;
    const sinceZoom = t - this.lastZoomAt;
    if (!canStartZoom || sinceZoom < autoZoomHold + autoZoomBetweenCuts) return;
    // A steady drift can earn a cut before the trail has stretched far enough in screen pixels.
    const steady = t - candidate.t >= candidate.wait + (distant ? .10 : .20) &&
      motion.degrees >= (distant ? 22 : 24);
    if (!steady && !(t - candidate.t >= candidate.wait && this.hasLongTrail(samples))) return;

    this.startZoom(t, x, y, t, drift);
  }

  updateDriftCut(t, angle, reliable) {
    const drift = this.zoomedDrift;
    if (!drift) return;
    if (!reliable) {
      drift.neutralSince = drift.reverseSince = null;
      drift.stableSince = null;
      drift.lastNeutralAt = -Infinity;
      return;
    }

    const magnitude = Math.abs(angle);
    if (magnitude <= 17) {
      drift.neutralSince ??= t;
      drift.lastNeutralAt = t;
      drift.reverseSince = null;
      if (t - drift.neutralSince < .35) return;
    } else {
      drift.neutralSince = null;
      // A reversal needs a brief neutral moment so an axis flip cannot earn a new close shot.
      const reversing = drift.side && Math.sign(angle) === -drift.side && magnitude >= 26 &&
        (drift.reverseSince !== null || t - drift.lastNeutralAt <= .35);
      if (!reversing) {
        drift.reverseSince = null;
        return;
      }
      drift.reverseSince ??= t;
      if (t - drift.reverseSince < .22) return;
    }
    this.zoomedDrift = this.zoomCandidate = null;
  }

  startZoom(t, x, y, targetAt = t, drift = 0) {
    const zoom = autoZoomMin + Math.random() * (autoZoomMax - autoZoomMin);
    this.zoomShot = this.createCameraShot(t, x, y, zoom, targetAt);
    this.startFollow(t, x, y, targetAt);
    this.zoomCandidate = null;
    this.lastZoomAt = t;
    if (this.zoomedDrift) {
      this.zoomedDrift.repeatUsed = true;
    } else {
      this.zoomedDrift = {
        side: Math.sign(drift), neutralSince: null, lastNeutralAt: -Infinity, reverseSince: null,
        followSince: null, stableSince: null, repeatUsed: false,
      };
    }
  }

  startFollow(t, x, y, targetAt = t) {
    this.followShot = this.createCameraShot(t, x, y, autoZoomFollow, targetAt);
  }

  createCameraShot(t, x, y, zoom, targetAt) {
    const cropCenter = (position, size, zoom) => {
      const half = size / (2 * zoom);
      return Math.max(half, Math.min(size - half, position));
    };
    const centerX = cropCenter(x, this.videoWidth, zoom);
    const centerY = cropCenter(y, this.videoHeight, zoom);
    return {
      t, zoom, x: centerX, y: centerY, centerX, centerY, vx: 0, vy: 0,
      cameraAt: t, targetX: x, targetY: y, targetAt, targetVx: 0, targetVy: 0,
    };
  }

  updateCameraShot(shot, t, x, y, deadZone) {
    const elapsed = t - shot.targetAt;
    if (elapsed <= 0) return;
    const maxStep = this.carLength * Math.min(1.25, Math.max(.55, 15 * elapsed));
    const reacquiring = elapsed > .18;
    if (!reacquiring && Math.hypot(x - shot.targetX, y - shot.targetY) > maxStep) return;

    Object.assign(shot, zoomCameraAt(shot, t));
    shot.cameraAt = t;
    const weight = 1 - Math.exp(-elapsed / .12);
    const vx = reacquiring ? 0 : (x - shot.targetX) / elapsed;
    const vy = reacquiring ? 0 : (y - shot.targetY) / elapsed;
    shot.targetVx += (vx - shot.targetVx) * weight;
    shot.targetVy += (vy - shot.targetVy) * weight;
    shot.centerX = followCameraAxis(shot.x, shot.vx, x, shot.targetVx, this.videoWidth, shot.zoom, this.carLength, deadZone);
    shot.centerY = followCameraAxis(shot.y, shot.vy, y, shot.targetVy, this.videoHeight, shot.zoom, this.carLength, deadZone);
    shot.targetX = x;
    shot.targetY = y;
    shot.targetAt = t;
  }

  viewport(time, width, height) {
    const shot = this.zoomShot;
    if (!shot || time >= shot.t + autoZoomHold) return null;
    return this.cameraViewport(shot, time, width, height);
  }

  cameraViewport(shot, time, width, height) {
    if (!shot || time < shot.t) return null;
    const { zoom } = shot;
    const cropWidth = width / zoom, cropHeight = height / zoom;
    const camera = zoomCameraAt(shot, time);
    return {
      zoom,
      x: Math.max(0, Math.min(width - cropWidth, camera.x - cropWidth / 2)),
      y: Math.max(0, Math.min(height - cropHeight, camera.y - cropHeight / 2)),
    };
  }

  hasLongTrail(samples) {
    // Evaluate the trail behind the current sample without involving the canvas renderer.
    const current = samples.at(-1);
    const maxDistance = this.length * this.carLength;
    const spacing = this.carLength * .2;
    const minimum = this.carLength * .45;
    if (this.trail <= .015 || maxDistance <= spacing) return false;
    let lastDistance = 0;
    for (let i = samples.length - 2; i >= 0; i--) {
      const { t, pathDistance, sprite } = samples[i];
      const distance = current.pathDistance - pathDistance;
      if (t < (this.trailStart ?? 0) || current.t - t > autoTrailHistorySeconds ||
          samples[i + 1].t - t > .18 || distance >= maxDistance) break;
      if (!sprite || distance - lastDistance < spacing) continue;
      lastDistance = distance;
      const fade = 1 - distance / maxDistance;
      const tone = .68 * (1 - this.ink) + .98 * (.44 + .56 * fade) * this.ink;
      if (distance >= minimum && tone * this.trail * fade >= .08) return true;
    }
    return false;
  }
}

const smokeVariants = 8;
const maxSmokePuffs = 140;

// How thick the smoke grows, from none to 1, for a car sliding at `angle` degrees and moving at `speed` car lengths a
// second. The smoke in the video and in the 3D replay both come from here. The 3D replay asks for white smoke that
// takes a deeper slide to be thick, and that is gone sooner on the straight.
// `full` is the angle of the slide at which the smoke is as thick as it gets.
function smokeDensityFor(angle, speed, startAngle, dust, full = 48) {
  const slip = Math.max(0, Math.min(1, (angle - startAngle) / (full - startAngle)));
  // On gravel, rolling wheels lift dust even before the car begins to slide.
  const rolling = Math.max(0, Math.min(1, (speed - .65) / 2.15));
  const road = dust ? (.06 + .30 * rolling) * (1 + (14 - startAngle) * .025) : 0;
  return road + (1 - road) * slip * slip * (3 - 2 * slip);
}

// Smoke builds quickly and trails off slowly, across dips in the drift angle while the car is still moving. `fall` is
// how slowly, in seconds.
function settleSmokeDensity(density, target, elapsed, fall = .42) {
  return density + (target - density) * (1 - Math.exp(-elapsed / (target > density ? .13 : fall)));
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
    this.nextHazeAt = 0;
    this.seed = 8233;
  }

  random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  update(samples, angle, length, tracked, enabled, amount = 1, startAngle = 14, dust = false) {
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
    const target = enabled && moving ? smokeDensityFor(angle, speed / length, startAngle, dust) : 0;
    this.density = settleSmokeDensity(this.density, target, Math.max(0, elapsed));
    if (!enabled || !moving || this.density < .015 || t < this.nextPuffAt) return;

    const origin = smokeOrigin(samples, length);
    if (!origin) return;
    this.nextPuffAt = t + .064 - .034 * this.density;
    const { x, y, forwardX, forwardY } = origin;
    const drag = Math.min(.075, length * .42 / speed);
    const carry = drag * (dust ? .30 : 1);
    const rearward = length * (dust ? .40 : .14);
    const wheelOffset = length * (dust ? .055 : .10);
    const opacity = (.12 + .60 * this.density) * Math.min(1, this.density / .20);
    for (const side of [-1, 1]) {
      if (this.puffs.length >= maxSmokePuffs) break;
      const spread = length * (.08 + this.random() * .12) * side;
      this.puffs.push({
        kind: dust ? 'dust' : 'white',
        t, x: x - forwardY * wheelOffset * side, y: y + forwardX * wheelOffset * side,
        vx: vx * carry - forwardX * rearward - forwardY * spread,
        vy: vy * carry - forwardY * rearward + forwardX * spread,
        life: ((dust ? .71 : 1.18) + this.random() * .27) * (1 + (amount - 1) * .18),
        size: length * ((dust ? .20 : .28) + this.random() * .16),
        growth: length * ((dust ? .95 : .65) + this.random() * .28) *
          (1 + (amount - 1) * .24) * (.70 + .30 * this.density),
        lift: length * (dust ? .16 : .12),
        alpha: Math.min(.95, opacity * (.8 + this.random() * .2) * amount),
        texture: Math.floor(this.random() * smokeVariants),
      });
    }
    if (dust && t >= this.nextHazeAt && this.puffs.length < maxSmokePuffs) {
      this.nextHazeAt = t + .18;
      // Fine dust lingers near the path, carrying little of the car's forward motion.
      const sideways = length * (.20 + this.random() * .12) * (this.random() < .5 ? -1 : 1);
      this.puffs.push({
        kind: 'haze', t, x, y,
        vx: vx * drag * .22 - forwardY * sideways,
        vy: vy * drag * .22 + forwardX * sideways,
        life: 2.75 + this.random() * .50,
        size: length * .56,
        growth: length * (1.40 + this.random() * .32),
        lift: length * .44,
        alpha: Math.min(.26, opacity * amount * .34),
        texture: Math.floor(this.random() * smokeVariants),
      });
    }
  }
}
