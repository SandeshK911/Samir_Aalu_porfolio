// ===================================================================
// Astrological dial behind the portrait (three.js).
// Vermilion ink on parchment: an outer ring of Nepali words about his
// role (projects, coordination, engineering...) with
// three-bar marks between them, a plain middle ring with twelve
// divisions, tick rings and a small orbiting circle. Rings are
// drawn into canvas textures, sit at slightly different depths,
// counter-rotate slowly and tilt toward the cursor.
// ===================================================================
import * as THREE from "three";

const canvas = document.getElementById("mandala");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const FPS = 20; // the dial turns very slowly: 20 fps is visually identical
const introPlaying = () => document.documentElement.classList.contains("intro-playing");
const TAU = Math.PI * 2;
const INK = "#8a3216";
const DEVA = '"Tiro Devanagari Sanskrit", serif';

// world units: the canvas half-width frames radius 1.0986 (fov 30, z 4.1)
const R_OUT = 0.93;     // outer rim; the photo is clipped to this circle
const PLANE = 0.98;     // half-size of each texture plane
const TEX = 2048;

// his role, in Nepali: project, coordination, operations, leadership,
// engineer, circuit, systems, planning
const WORDS = ["परियोजना", "समन्वय", "सञ्चालन", "नेतृत्व", "अभियन्ता", "परिपथ", "प्रणाली", "योजना"];

if (canvas) {
  const fontReady = document.fonts
    ? Promise.race([document.fonts.load(`80px ${DEVA}`), new Promise((r) => setTimeout(r, 2500))])
    : Promise.resolve();
  fontReady.then(() => {
    try { init(); } catch (e) { console.warn("Dial disabled:", e); }
  });
}

/** Draws into a square 2D canvas with helpers in world units. */
function paint(draw) {
  const c = document.createElement("canvas");
  c.width = c.height = TEX;
  const ctx = c.getContext("2d");
  const k = TEX / 2 / PLANE; // px per world unit
  ctx.translate(TEX / 2, TEX / 2);
  ctx.strokeStyle = ctx.fillStyle = INK;
  ctx.lineCap = "round";
  const h = {
    k,
    ring(r, w = 2) {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.arc(0, 0, r * k, 0, TAU);
      ctx.stroke();
    },
    /** Text centred on radius r at angle a (0 = top, clockwise), facing outward. */
    text(str, r, a, size) {
      ctx.save();
      ctx.rotate(a);
      ctx.font = `${size * k}px ${DEVA}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(str, 0, -r * k);
      ctx.restore();
    },
    /** Radial tick from r0 to r1 at angle a. */
    tick(r0, r1, a, w = 2) {
      ctx.save();
      ctx.rotate(a);
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(0, -r0 * k);
      ctx.lineTo(0, -r1 * k);
      ctx.stroke();
      ctx.restore();
    },
    /** Three short bars (the middle one broken) tangent to radius r at angle a. */
    bars(r, a, len, gap) {
      ctx.save();
      ctx.rotate(a);
      ctx.lineWidth = 0.012 * k;
      ctx.lineCap = "butt";
      for (let i = -1; i <= 1; i++) {
        const y = -(r + i * gap) * k, L = len * k;
        ctx.beginPath();
        if (i === 0) {
          ctx.moveTo(-L / 2, y); ctx.lineTo(-L * 0.1, y);
          ctx.moveTo(L * 0.1, y); ctx.lineTo(L / 2, y);
        } else {
          ctx.moveTo(-L / 2, y); ctx.lineTo(L / 2, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    },
  };
  draw(h, ctx);
  return c;
}

function init() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  camera.position.z = 4.1;

  const root = new THREE.Group();
  scene.add(root);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  function disc(texCanvas, z, opacity) {
    const tex = new THREE.CanvasTexture(texCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PLANE * 2, PLANE * 2), mat);
    mesh.position.z = z;
    const g = new THREE.Group();
    g.add(mesh);
    root.add(g);
    return g;
  }

  // Outer ring: double rim, Sanskrit words, three-bar marks
  const outer = disc(paint((h) => {
    h.ring(R_OUT, 5);
    h.ring(R_OUT - 0.018, 2);
    const n = WORDS.length;
    WORDS.forEach((w, i) => h.text(w, 0.856, (i / n) * TAU, 0.088));
    for (let i = 0; i < n; i++) h.bars(0.858, ((i + 0.5) / n) * TAU, 0.07, 0.022);
    h.ring(0.79, 2.5);
  }), 0, 0.95);

  // Middle ring: twelve divisions between double rings, fine ticks
  const middle = disc(paint((h) => {
    h.ring(0.765, 1.5);
    for (let i = 0; i < 12; i++) h.tick(0.68, 0.765, (i / 12) * TAU, 1.5);
    h.ring(0.68, 2);
    h.ring(0.668, 1.2);
    for (let i = 0; i < 96; i++) h.tick(0.632, i % 8 ? 0.65 : 0.66, (i / 96) * TAU, i % 8 ? 1.2 : 2);
    h.ring(0.632, 1.2);
  }), 0.05, 0.85);

  // Inner ring: faint circles mostly behind the face
  const inner = disc(paint((h) => {
    h.ring(0.52, 1.5);
    h.ring(0.42, 1);
    for (let i = 0; i < 4; i++) h.bars(0.47, (i / 4) * TAU + TAU / 8, 0.05, 0.016);
  }), 0.1, 0.55);

  // Small circle that orbits along the outer ring
  const orbit = new THREE.Group();
  const dot = new THREE.Mesh(
    new THREE.RingGeometry(0.03, 0.036, 48),
    new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.85, depthWrite: false })
  );
  dot.position.set(0, 0.79, 0.02);
  orbit.add(dot);
  root.add(orbit);

  // ---------------------------------------------------------------
  // Sizing, motion, render loop
  // ---------------------------------------------------------------
  const resize = () => {
    const s = canvas.clientWidth;
    if (s) renderer.setSize(s, s, false);
  };
  new ResizeObserver(() => { resize(); render(lastT); }).observe(canvas);
  resize();

  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener("mousemove", (e) => {
    const r = canvas.getBoundingClientRect();
    tilt.tx = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / innerHeight)) * 0.25;
    tilt.ty = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / innerWidth)) * 0.3;
  });
  document.addEventListener("mouseleave", () => { tilt.tx = tilt.ty = 0; });

  let lastT = 0;
  function render(t) {
    lastT = t;
    tilt.x += (tilt.tx - tilt.x) * 0.08;
    tilt.y += (tilt.ty - tilt.y) * 0.08;
    root.rotation.set(tilt.x, tilt.y, 0);
    outer.rotation.z = t * 0.03;
    middle.rotation.z = -t * 0.045;
    inner.rotation.z = t * 0.06;
    orbit.rotation.z = -t * 0.12;
    renderer.render(scene, camera);
  }

  // first frame straight away, so the dial is already there as the intro lifts
  render(0);
  if (reduceMotion) return;

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(canvas);
  const clock = new THREE.Clock();
  let last = 0;
  renderer.setAnimationLoop(() => {
    // nothing to draw while hidden, off screen, or under the opening intro
    if (!visible || document.hidden || introPlaying()) return;
    const t = clock.getElapsedTime();
    if (t - last < 1 / FPS) return;
    last = t;
    render(t);
  });
}
