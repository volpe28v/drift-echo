class AutoDirector {
  constructor(carLength) {
    this.carLength = Math.max(1, carLength);
    this.angle = 0;
    this.trail = 0;
    this.length = 0;
    this.candidateSince = null;
    this.trailStart = null;
  }

  update({ t, x, y, drift }) {
    const previous = this.previous;
    this.previous = { t, x, y };
    if (!previous || t - previous.t > .18) {
      this.angle = this.trail = this.length = 0;
      this.candidateSince = null;
      this.trailStart = null;
      return;
    }

    const dt = t - previous.t;
    if (dt <= 0) return;
    const moving = Math.hypot(x - previous.x, y - previous.y) > this.carLength * .45 * dt;

    // Use the angle magnitude so the folded axis stays continuous around 90 degrees.
    this.angle += ((moving ? Math.abs(drift) : 0) - this.angle) * (1 - Math.exp(-dt / .065));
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
    const lengthTime = targetLength > this.length ? .62 : .46;
    const alphaTime = targetAlpha > this.trail ? .24 : .42;
    this.length += (targetLength - this.length) * (1 - Math.exp(-dt / lengthTime));
    this.trail += (targetAlpha - this.trail) * (1 - Math.exp(-dt / alphaTime));

    if (this.trailStart !== null && support === 0 && this.length < .04 && this.trail < .04) {
      this.trailStart = this.candidateSince = null;
    }
  }

  frame(time) {
    if (!this.previous) return { distance: 0, alpha: 0, since: 0 };
    const age = Math.max(0, time - this.previous.t - .055);
    return {
      distance: this.length * this.carLength * Math.exp(-age / .46),
      alpha: this.trail * Math.exp(-age / .42),
      since: this.trailStart ?? 0,
    };
  }
}
