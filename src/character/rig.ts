// ===================================================================
// CharacterRig: renders the layered illustration with three.js and
// drives it with the controllers.
//
// Layers (back to front): body (warped mesh: breathing, posture,
// delayed body turn), head (warped mesh: turn parallax, nod, hair
// sway), eyes (2D canvas textures: sclera, moving iris, eyelids),
// brows and mouth (transformed planes).
// ===================================================================
import * as THREE from "three";
import {
  IMAGE, LAYERS, HEAD_PIVOT, FACE, MOUTH_CENTRE, EYES, LIMITS, EXPRESSIONS,
  type Box, type Expression, type ExpressionPose, type EyeShape,
} from "./config";
import { Spring, BlinkController, IdleController, GestureController, type Gesture } from "./controllers";

export interface RigOptions {
  intensity: number;
  idle: boolean;
  cursorTracking: boolean;
  blinking: boolean;
  hairPhysics: boolean;
  expression: Expression;
  reducedMotion: boolean;
}

export interface PointerState {
  /** Cursor relative to the face, roughly -1..1 across the viewport. */
  nx: number;
  ny: number;
  active: boolean;
  hover: boolean;
}

const TAU = Math.PI * 2;
/** Warm parchment tone multiplied into every layer (replaces a CSS sepia filter). */
const TONE = new THREE.Color(0xfff0dc);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const gauss = (d: number, s: number) => Math.exp(-(d * d) / (2 * s * s));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------------------------------------------------------------------
// Weights shared by the head mesh and the features riding on it
// ---------------------------------------------------------------------
/** 1 at the centre of the face, falling off toward the edges (turn parallax). */
const faceDepth = (x: number, y: number) => gauss(x - FACE.cx, 190) * gauss(y - FACE.cy, 230);
/** Whole-head shift fades out down the neck so it stays attached to the body. */
const neckHold = (y: number) => clamp((HEAD_PIVOT.y - y) / 160);
/** Hair = outside the face oval and above the shoulders. Lower locks swing more. */
function hairWeight(x: number, y: number) {
  const r = Math.hypot((x - FACE.cx) / FACE.rx, (y - FACE.cy) / FACE.ry);
  return smooth(0.92, 1.45, r) * (1 - smooth(640, 730, y)) * (0.55 + 0.45 * smooth(120, 600, y));
}

interface Warp {
  mesh: THREE.Mesh;
  pos: THREE.BufferAttribute;
  lx: Float32Array; ly: Float32Array; // rest position (mesh local)
  gx: Float32Array; gy: Float32Array; // rest position (image px)
}

export class CharacterRig {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(0, IMAGE.w, 0, -IMAGE.h, -10, 10);
  private head = new THREE.Group();
  private bodyWarp!: Warp;
  private headWarp!: Warp;
  private headW!: { depth: Float32Array; hold: Float32Array; hair: Float32Array };
  private bodyW!: { shoulder: Float32Array; chest: Float32Array; turn: Float32Array };
  private eyes: EyeLayer[] = [];
  private brows: { group: THREE.Group; x: number; y: number }[] = [];
  private mouth!: THREE.Group;
  private disposables: { dispose(): void }[] = [];

  // controllers
  private blink = new BlinkController();
  private idle = new IdleController();
  private gesture = new GestureController();
  private yaw = new Spring(0, 32, 0.9);
  private pitch = new Spring(0, 32, 0.9);
  private gazeX = new Spring(0, 260, 1);
  private gazeY = new Spring(0, 260, 1);
  private bodyYaw = new Spring(0, 7, 1);     // delayed secondary motion
  private hairX = new Spring(0, 26, 0.38);   // follow-through, overshoots
  private hairY = new Spring(0, 26, 0.45);
  private hover = new Spring(0, 30, 1);
  private browReact = new Spring(0, 40, 1);
  private pose: Record<keyof ExpressionPose, Spring>;

  private clock = 0;
  private running = false;
  private lastTime = 0;
  private activeAt = 0;
  private frame = 0;

  options: RigOptions = {
    intensity: 1, idle: true, cursorTracking: true, blinking: true,
    hairPhysics: true, expression: "neutral", reducedMotion: false,
  };
  pointer: PointerState = { nx: 0, ny: 0, active: false, hover: false };
  onReady?: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const p = {} as Record<keyof ExpressionPose, Spring>;
    for (const k of Object.keys(EXPRESSIONS.neutral) as (keyof ExpressionPose)[]) {
      p[k] = new Spring(EXPRESSIONS.neutral[k], 45, 1);
    }
    this.pose = p;
  }

  // -------------------------------------------------------------------
  // Loading and scene construction
  // -------------------------------------------------------------------
  async load(): Promise<void> {
    const loader = new THREE.TextureLoader();
    const tex = (src: string) => loader.loadAsync(src).then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.disposables.push(t);
      return t;
    });
    const img = new Image();
    img.src = IMAGE.src;
    const [body, head, browL, browR, mouth] = await Promise.all([
      tex(LAYERS.body.src), tex(LAYERS.head.src), tex(LAYERS.browL.src), tex(LAYERS.browR.src), tex(LAYERS.mouth.src),
      img.decode(),
    ]);

    // body, in image space
    this.bodyWarp = this.warp(body, LAYERS.body, 20, 22, { x: 0, y: 0 }, 0);
    this.scene.add(this.bodyWarp.mesh);
    const bw = this.bodyWarp, n = bw.gx.length;
    this.bodyW = { shoulder: new Float32Array(n), chest: new Float32Array(n), turn: new Float32Array(n) };
    for (let i = 0; i < n; i++) {
      const x = bw.gx[i], y = bw.gy[i];
      this.bodyW.shoulder[i] = gauss(y - 880, 120) * smooth(640, 760, y);
      this.bodyW.chest[i] = smooth(780, 1050, y);
      this.bodyW.turn[i] = bodyTurn(x, y);
    }

    // head group pivots at the neck
    this.head.position.set(HEAD_PIVOT.x, -HEAD_PIVOT.y, 0);
    this.scene.add(this.head);
    this.headWarp = this.warp(head, LAYERS.head, 36, 44, HEAD_PIVOT, 1);
    this.head.add(this.headWarp.mesh);
    const hw = this.headWarp, m = hw.gx.length;
    this.headW = { depth: new Float32Array(m), hold: new Float32Array(m), hair: new Float32Array(m) };
    for (let i = 0; i < m; i++) {
      const x = hw.gx[i], y = hw.gy[i];
      this.headW.depth[i] = faceDepth(x, y);
      this.headW.hold[i] = neckHold(y);
      this.headW.hair[i] = hairWeight(x, y);
    }

    // eyes
    for (const shape of [EYES.left, EYES.right]) {
      const eye = new EyeLayer(shape, img, 2);
      this.head.add(eye.mesh);
      this.disposables.push(eye);
      this.eyes.push(eye);
    }

    // brows, each in a group pivoting at its centre
    for (const [t, box] of [[browL, LAYERS.browL], [browR, LAYERS.browR]] as const) {
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      const g = new THREE.Group();
      g.position.set(cx - HEAD_PIVOT.x, -(cy - HEAD_PIVOT.y), 0);
      g.add(this.plane(t, box.w, box.h, 3));
      this.head.add(g);
      this.brows.push({ group: g, x: cx, y: cy });
    }

    // mouth, scaled about the centre of the lips
    this.mouth = new THREE.Group();
    this.mouth.position.set(MOUTH_CENTRE.x - HEAD_PIVOT.x, -(MOUTH_CENTRE.y - HEAD_PIVOT.y), 0);
    const mm = this.plane(mouth, LAYERS.mouth.w, LAYERS.mouth.h, 3);
    mm.position.set(
      LAYERS.mouth.x + LAYERS.mouth.w / 2 - MOUTH_CENTRE.x,
      -(LAYERS.mouth.y + LAYERS.mouth.h / 2 - MOUTH_CENTRE.y), 0,
    );
    this.mouth.add(mm);
    this.head.add(this.mouth);

    this.step(0);
    this.onReady?.();
  }

  private material(t: THREE.Texture) {
    const m = new THREE.MeshBasicMaterial({ map: t, color: TONE, transparent: true, depthTest: false, depthWrite: false });
    this.disposables.push(m);
    return m;
  }

  private plane(t: THREE.Texture, w: number, h: number, order: number) {
    const geo = new THREE.PlaneGeometry(w, h);
    this.disposables.push(geo);
    const mesh = new THREE.Mesh(geo, this.material(t));
    mesh.renderOrder = order;
    return mesh;
  }

  /** Subdivided plane whose vertices can be displaced every frame. */
  private warp(t: THREE.Texture, box: Box, sx: number, sy: number, origin: { x: number; y: number }, order: number): Warp {
    const geo = new THREE.PlaneGeometry(box.w, box.h, sx, sy);
    this.disposables.push(geo);
    const mesh = new THREE.Mesh(geo, this.material(t));
    mesh.renderOrder = order;
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    mesh.position.set(cx - origin.x, -(cy - origin.y), 0);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const n = pos.count;
    const lx = new Float32Array(n), ly = new Float32Array(n), gx = new Float32Array(n), gy = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      lx[i] = pos.getX(i); ly[i] = pos.getY(i);
      gx[i] = cx + lx[i]; gy[i] = cy - ly[i];
    }
    return { mesh, pos, lx, ly, gx, gy };
  }

  // -------------------------------------------------------------------
  // Public control
  // -------------------------------------------------------------------
  setSize(w: number, h: number) {
    if (w > 0 && h > 0) this.renderer.setSize(w, h, false);
    if (!this.running && this.headWarp) this.renderer.render(this.scene, this.camera);
  }

  play(g: Gesture) {
    if (this.options.reducedMotion) {
      this.hover.target = 1; // still smile, without the movement
      return;
    }
    this.gesture.play(g);
  }

  start() {
    if (this.running || !this.headWarp) return;
    this.running = true;
    this.lastTime = performance.now();
    const loop = (now: number) => {
      if (!this.running) return;
      this.frame = requestAnimationFrame(loop);
      const elapsed = now - this.lastTime;
      // full frame rate while the visitor interacts or a gesture plays;
      // the idle motion (breathing, drift, blinks) is smooth at 30 fps
      const busy = now - this.activeAt < 1500 || this.gesture.active || this.pointer.hover;
      if (!busy && elapsed < 1000 / 30 - 2) return;
      // rAF timestamps can predate start(): never step backwards
      const dt = Math.min(0.05, Math.max(0, elapsed / 1000));
      this.lastTime = now;
      this.step(dt);
    };
    this.frame = requestAnimationFrame(loop);
  }

  /** Call on pointer activity: runs at full frame rate for a moment. */
  markActive() {
    this.activeAt = performance.now();
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.frame);
  }

  dispose() {
    this.stop();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
  }

  // -------------------------------------------------------------------
  // Per-frame update
  // -------------------------------------------------------------------
  private step(dt: number) {
    const o = this.options;
    const p = this.pointer;
    const reduced = o.reducedMotion;
    const k = clamp(o.intensity, 0, 2);
    this.clock += dt;
    const t = this.clock;

    const tracking = o.cursorTracking && p.active;
    this.idle.update(dt, o.idle && !reduced, tracking ? 0.25 : 1);
    const blink = this.blink.update(dt, o.blinking);
    this.gesture.update(dt);

    // --- targets ---------------------------------------------------
    this.hover.target = p.hover ? 1 : 0;
    const hover = this.hover.update(dt);
    const nx = tracking ? p.nx : 0, ny = tracking ? p.ny : 0;
    this.yaw.target = nx * 0.9 + this.idle.driftYaw + this.idle.posture.value * 0.08;
    this.pitch.target = ny * 0.6 + this.idle.driftPitch;
    this.bodyYaw.target = this.yaw.target * 0.55 + this.idle.posture.value * 0.25;
    // eye contact while hovered, otherwise the pupils follow the cursor
    const contact = 1 - hover * 0.75;
    this.browReact.target = tracking ? -Math.max(0, -ny) * 2.2 : 0;

    // expression: base, warmed by hover, then by gesture smiles
    const baseP = EXPRESSIONS[o.expression] ?? EXPRESSIONS.neutral;
    const smileP = this.gesture.current === "greet" ? EXPRESSIONS.greeting : EXPRESSIONS.happy;
    const hoverP = o.expression === "neutral" || o.expression === "focused" ? EXPRESSIONS.happy : baseP;
    for (const key of Object.keys(this.pose) as (keyof ExpressionPose)[]) {
      let v = lerp(baseP[key], hoverP[key], hover);
      v = lerp(v, smileP[key], this.gesture.smile);
      this.pose[key].target = v;
      this.pose[key].update(dt);
    }
    const pose = (key: keyof ExpressionPose) => this.pose[key].value;

    this.gazeX.target = (nx * LIMITS.gazeX * contact) + pose("gazeX");
    this.gazeY.target = (ny * LIMITS.gazeY * contact) + pose("gazeY");

    // --- springs ---------------------------------------------------
    const yaw = this.yaw.update(dt);
    const pitch = this.pitch.update(dt) + pose("pitch") + this.gesture.pitch;
    const gx = clamp(this.gazeX.update(dt), -LIMITS.gazeX - 2, LIMITS.gazeX + 2);
    const gy = clamp(this.gazeY.update(dt), -LIMITS.gazeY - 1, LIMITS.gazeY + 1);
    const bodyYaw = this.bodyYaw.update(dt);
    this.hairX.target = yaw;
    this.hairY.target = pitch;
    const hairLagX = (this.hairX.update(dt) - yaw) * -LIMITS.hairPx * 2.2;
    const hairLagY = (this.hairY.update(dt) - pitch) * -LIMITS.hairPx * 1.2;
    const browReact = this.browReact.update(dt);

    // --- body ------------------------------------------------------
    const breath = reduced ? 0 : this.idle.breath;
    const lift = (breath * LIMITS.breathPx + this.gesture.shoulders) * k;
    const bodyPx = bodyYaw * 5 * k;
    {
      const w = this.bodyWarp, W = this.bodyW, pos = w.pos;
      for (let i = 0; i < pos.count; i++) {
        const dx = (w.gx[i] - 600) * breath * 0.0035 * W.chest[i] * k + bodyPx * W.turn[i];
        const dy = -lift * W.shoulder[i];
        pos.setXY(i, w.lx[i] + dx, w.ly[i] - dy);
      }
      pos.needsUpdate = true;
    }

    // --- head ------------------------------------------------------
    const turnPx = yaw * LIMITS.turnPx * k;
    const nodPx = pitch * LIMITS.nodPx * k;
    const hairOn = o.hairPhysics && !reduced;
    const hairAmp = hairOn ? LIMITS.hairPx * 0.45 * k : 0;
    const lagX = hairOn ? hairLagX * k : 0, lagY = hairOn ? hairLagY * k : 0;
    {
      const w = this.headWarp, W = this.headW, pos = w.pos;
      for (let i = 0; i < pos.count; i++) {
        const x = w.gx[i], y = w.gy[i], d = W.depth[i], hold = W.hold[i], h = W.hair[i];
        let dx = turnPx * d + turnPx * 0.35 * hold;
        let dy = nodPx * d + nodPx * 0.3 * hold;
        if (h > 0) {
          dx += h * (lagX + Math.sin(t * 1.7 + y * 0.013 + x * 0.004) * hairAmp);
          dy += h * (lagY * 0.5 + Math.cos(t * 1.3 + x * 0.01) * hairAmp * 0.3);
        }
        pos.setXY(i, w.lx[i] + dx, w.ly[i] - dy);
      }
      pos.needsUpdate = true;
    }
    const roll = (pose("roll") + this.idle.driftRoll + this.gesture.roll + yaw * 0.025) * k;
    const squash = this.gesture.squash * k;
    // the head rides on the shoulders and the delayed body turn
    const pivotLift = lift * gauss(HEAD_PIVOT.y - 880, 120);
    this.head.position.set(HEAD_PIVOT.x + bodyPx * bodyTurn(HEAD_PIVOT.x, HEAD_PIVOT.y), -HEAD_PIVOT.y + pivotLift, 0);
    this.head.rotation.z = -roll;
    this.head.scale.set(1 + squash * 0.5, 1 - squash, 1);

    // --- features follow the warp at their centres ------------------
    const off = (x: number, y: number) => {
      const d = faceDepth(x, y), hold = neckHold(y);
      return [turnPx * d + turnPx * 0.35 * hold, nodPx * d + nodPx * 0.3 * hold] as const;
    };
    const lid = Math.max(blink, pose("lid"));
    for (const eye of this.eyes) {
      const [dx, dy] = off(eye.cx, eye.cy);
      eye.mesh.position.set(eye.cx - HEAD_PIVOT.x + dx, -(eye.cy - HEAD_PIVOT.y) - dy, 0);
      // irises shift a touch with the head turn too, so the gaze reads as 3D
      eye.draw(gx + turnPx * 0.15, gy + nodPx * 0.1, lid);
    }
    const browLift = [pose("browL"), pose("browR")];
    const browTilt = [pose("tiltL"), -pose("tiltR")];
    this.brows.forEach((b, i) => {
      const [dx, dy] = off(b.x, b.y);
      b.group.position.set(b.x - HEAD_PIVOT.x + dx, -(b.y - HEAD_PIVOT.y) - dy - (browLift[i] + browReact) , 0);
      b.group.rotation.z = -browTilt[i];
    });
    {
      const [dx, dy] = off(MOUTH_CENTRE.x, MOUTH_CENTRE.y);
      this.mouth.position.set(MOUTH_CENTRE.x - HEAD_PIVOT.x + dx, -(MOUTH_CENTRE.y - HEAD_PIVOT.y) - dy, 0);
      this.mouth.scale.set(pose("mouthSX"), pose("mouthSY"), 1);
    }

    this.renderer.render(this.scene, this.camera);
  }
}

/** Darken a #rrggbb colour by factor f (0..1). */
function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(v * f).toString(16).padStart(2, "0");
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

/** How much of the delayed body turn reaches a point: chest most, edges less. */
function bodyTurn(x: number, y: number) {
  return gauss(x - 600, 330) * smooth(700, 950, y);
}

// ---------------------------------------------------------------------
// Eye: sclera, iris cut from the illustration and moved by the gaze,
// and an upper lid that lowers for blinks and expressions. Drawn into a
// small canvas only when something changed.
// ---------------------------------------------------------------------
class EyeLayer {
  readonly mesh: THREE.Mesh;
  readonly cx: number;
  readonly cy: number;
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private box: Box;
  private last = [NaN, NaN, NaN];
  private geo: THREE.PlaneGeometry;
  private mat: THREE.MeshBasicMaterial;

  constructor(private s: EyeShape, private img: HTMLImageElement, private scale: number) {
    const x0 = s.l[0] - 9, x1 = s.r[0] + 9, y0 = s.top[1] - 9, y1 = s.bottom[1] + 6;
    this.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    this.cx = x0 + this.box.w / 2;
    this.cy = y0 + this.box.h / 2;
    const c = document.createElement("canvas");
    c.width = Math.ceil(this.box.w * scale);
    c.height = Math.ceil(this.box.h * scale);
    this.ctx = c.getContext("2d")!;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.geo = new THREE.PlaneGeometry(this.box.w, this.box.h);
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, color: TONE, transparent: true, depthTest: false, depthWrite: false });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.renderOrder = 2;
  }

  draw(gx: number, gy: number, lid: number) {
    const L = this.last;
    if (Math.abs(L[0] - gx) < 0.04 && Math.abs(L[1] - gy) < 0.04 && Math.abs(L[2] - lid) < 0.004) return;
    L[0] = gx; L[1] = gy; L[2] = lid;
    const { ctx, s, box, scale } = this;
    ctx.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale);
    ctx.clearRect(box.x, box.y, box.w, box.h);
    ctx.save();
    // eye opening
    ctx.beginPath();
    ctx.moveTo(s.l[0], s.l[1]);
    ctx.quadraticCurveTo(s.top[0], s.top[1], s.r[0], s.r[1]);
    ctx.quadraticCurveTo(s.bottom[0], s.bottom[1], s.l[0], s.l[1]);
    ctx.closePath();
    ctx.clip();
    // sclera with the soft shadow cast by the upper lid
    const g = ctx.createLinearGradient(0, s.top[1] + 4, 0, s.bottom[1]);
    g.addColorStop(0, "#d9cbc5");
    g.addColorStop(0.45, s.sclera);
    g.addColorStop(1, s.sclera);
    ctx.fillStyle = g;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    // iris
    const { x, y, r } = s.iris;
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + gx, y + gy, r, 0, TAU);
    ctx.clip();
    const pad = r + 1;
    ctx.drawImage(this.img, x - pad, y - pad, pad * 2, pad * 2, x - pad + gx, y - pad + gy, pad * 2, pad * 2);
    ctx.restore();
    ctx.restore();
    // upper lid: drawn past the opening so it also covers the eye corners
    // and the original lash line, then carries its own lash line down
    if (lid > 0.002) {
      const f = clamp(lid);
      const E = 5; // how far the lid reaches past each corner
      const lx = s.l[0] - E, rx = s.r[0] + E;
      const cxp = lerp(s.top[0], s.bottom[0], f);
      const cyp = lerp(s.top[1] - 2, s.bottom[1] + 3, f);
      const ly = lerp(s.l[1] - 3, s.l[1] + 1, f), ry = lerp(s.r[1] - 3, s.r[1] + 1, f);
      ctx.save();
      ctx.globalAlpha = clamp(f * 8);
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.quadraticCurveTo(s.top[0], s.top[1] - 7, rx, ry);
      ctx.quadraticCurveTo(cxp, cyp, lx, ly);
      ctx.closePath();
      const g2 = ctx.createLinearGradient(0, s.top[1] - 7, 0, cyp);
      g2.addColorStop(0, s.lid);
      g2.addColorStop(1, shade(s.lid, 0.9));
      ctx.fillStyle = g2;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(lx + 2, ly + 0.5);
      ctx.quadraticCurveTo(cxp, cyp, rx - 2, ry + 0.5);
      ctx.lineWidth = 3.2;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#1d1411";
      ctx.stroke();
      ctx.restore();
    }
    this.tex.needsUpdate = true;
  }

  dispose() {
    this.tex.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
