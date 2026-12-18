// ===================================================================
// Animation controllers: springs, blinking, idle motion, gestures.
// Each controller is updated once per frame with the frame delta (s).
// ===================================================================

/** Damped spring toward a target. ratio < 1 overshoots (follow-through). */
export class Spring {
  value: number;
  velocity = 0;
  target: number;
  constructor(value = 0, public stiffness = 60, public ratio = 1) {
    this.value = value;
    this.target = value;
  }
  update(dt: number): number {
    if (!(dt > 0)) return this.value;
    const k = this.stiffness;
    const c = 2 * Math.sqrt(k) * this.ratio;
    // semi-implicit Euler, sub-stepped for stability at low frame rates
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const a = k * (this.target - this.value) - c * this.velocity;
      this.velocity += a * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
  snap(v: number) {
    this.value = this.target = v;
    this.velocity = 0;
  }
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Randomised blinking every 3-7 s, sometimes a double blink. */
export class BlinkController {
  private timer = rand(1.5, 3.5);
  private phase = -1; // -1 idle, otherwise seconds into the blink
  private queued = 0;
  /** 0 open .. 1 closed */
  value = 0;
  update(dt: number, enabled: boolean): number {
    if (!enabled) { this.value = 0; this.phase = -1; return 0; }
    if (this.phase < 0) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.phase = 0;
        this.queued = Math.random() < 0.15 ? 1 : 0;
      }
    } else {
      this.phase += dt;
      const CLOSE = 0.07, HOLD = 0.03, OPEN = 0.11;
      const p = this.phase;
      if (p < CLOSE) this.value = easeInOut(p / CLOSE);
      else if (p < CLOSE + HOLD) this.value = 1;
      else if (p < CLOSE + HOLD + OPEN) this.value = 1 - easeInOut((p - CLOSE - HOLD) / OPEN);
      else {
        this.value = 0;
        this.phase = -1;
        this.timer = this.queued ? 0.12 : rand(3, 7);
        this.queued = 0;
      }
    }
    return this.value;
  }
  trigger() { if (this.phase < 0) this.timer = 0; }
}

/** Breathing plus slow, layered drift and occasional posture shifts. */
export class IdleController {
  private t = rand(0, 100);
  private postureTimer = rand(6, 10);
  posture = new Spring(0, 6, 1);
  breath = 0;   // 0..1
  driftYaw = 0;
  driftPitch = 0;
  driftRoll = 0;
  update(dt: number, enabled: boolean, idleWeight: number) {
    if (!enabled) {
      this.breath = 0; this.driftYaw = this.driftPitch = this.driftRoll = 0;
      this.posture.snap(0);
      return;
    }
    this.t += dt;
    const t = this.t;
    // ~15 breaths a minute, slightly asymmetric (quicker in, slower out)
    const b = (t / 4) % 1;
    this.breath = b < 0.42 ? easeInOut(b / 0.42) : 1 - easeInOut((b - 0.42) / 0.58);
    // drift only when the visitor is not steering the head
    this.driftYaw = (Math.sin(t * 0.37) * 0.6 + Math.sin(t * 0.83 + 1.3) * 0.4) * 0.12 * idleWeight;
    this.driftPitch = (Math.sin(t * 0.29 + 0.7) * 0.7 + Math.sin(t * 0.61) * 0.3) * 0.08 * idleWeight;
    this.driftRoll = Math.sin(t * 0.23 + 2.1) * 0.018 * idleWeight;
    this.postureTimer -= dt;
    if (this.postureTimer <= 0) {
      this.posture.target = rand(-1, 1);
      this.postureTimer = rand(7, 12);
    }
    this.posture.update(dt);
  }
}

interface Key { t: number; v: number }
/** Piecewise eased curve through keyframes. */
function curve(keys: Key[], t: number): number {
  if (t <= keys[0].t) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1], b = keys[i];
    if (t <= b.t) return a.v + (b.v - a.v) * easeInOut((t - a.t) / (b.t - a.t));
  }
  return keys[keys.length - 1].v;
}

export type Gesture = "nod" | "greet";

/** Pose-to-pose gestures with anticipation and settle. */
export class GestureController {
  private gesture: Gesture | null = null;
  private t = 0;
  pitch = 0;      // added head pitch (-1 up .. 1 down)
  roll = 0;
  squash = 0;     // vertical squash of the head (0 none)
  shoulders = 0;  // shoulder lift, px
  smile = 0;      // 0..1, pulls the expression toward happy/greeting
  get active() { return this.gesture !== null; }
  get current() { return this.gesture; }

  play(g: Gesture) { this.gesture = g; this.t = 0; }

  update(dt: number) {
    if (!this.gesture) { this.pitch = this.roll = this.squash = this.shoulders = this.smile = 0; return; }
    this.t += dt;
    const t = this.t;
    if (this.gesture === "nod") {
      // anticipation up, nod down, small rebound, settle
      this.pitch = curve([{ t: 0, v: 0 }, { t: 0.12, v: -0.3 }, { t: 0.34, v: 1 }, { t: 0.6, v: -0.15 }, { t: 0.85, v: 0.05 }, { t: 1.05, v: 0 }], t);
      this.squash = curve([{ t: 0, v: 0 }, { t: 0.3, v: 0 }, { t: 0.36, v: 0.012 }, { t: 0.5, v: 0 }], t);
      this.smile = curve([{ t: 0, v: 0 }, { t: 0.25, v: 1 }, { t: 1.4, v: 1 }, { t: 1.9, v: 0 }], t);
      this.roll = 0; this.shoulders = 0;
      if (t > 1.9) this.gesture = null;
    } else {
      // greeting: shoulders lift, head tilts, warm nod, smile held a little longer
      this.shoulders = curve([{ t: 0, v: 0 }, { t: 0.35, v: 3 }, { t: 0.9, v: 0.5 }, { t: 1.4, v: 0 }], t);
      this.roll = curve([{ t: 0, v: 0 }, { t: 0.4, v: 0.06 }, { t: 1.6, v: 0.05 }, { t: 2.2, v: 0 }], t);
      this.pitch = curve([{ t: 0, v: 0 }, { t: 0.5, v: -0.2 }, { t: 0.8, v: 0.7 }, { t: 1.15, v: -0.1 }, { t: 1.5, v: 0 }], t);
      this.squash = curve([{ t: 0, v: 0 }, { t: 0.75, v: 0 }, { t: 0.82, v: 0.01 }, { t: 0.95, v: 0 }], t);
      this.smile = curve([{ t: 0, v: 0 }, { t: 0.4, v: 1 }, { t: 2.2, v: 1 }, { t: 2.8, v: 0 }], t);
      if (t > 2.8) this.gesture = null;
    }
  }
}
