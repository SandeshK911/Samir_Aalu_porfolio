// ===================================================================
// 3D temple background (three.js)
// A single Nepali pagoda temple, in the style of Nyatapola (Bhaktapur):
// five-level stepped plinth with a guarded staircase, red-brick walls
// with carved wooden doors and windows, five flared roofs held up by
// carved struts (tunala), bells along the eaves, a gilded top roof,
// golden pinnacle (gajur) and a hanging golden banner (pataka).
// Drawn in a sepia / ink style so it sits on the parchment like an
// illustration. The camera circles it as you scroll and tilts with
// the mouse.
// ===================================================================
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Performance budget: this is a faint background, so it renders at a
// modest resolution and frame rate.
// a faint, blended background: three-quarter resolution is indistinguishable
// and draws ~3x fewer pixels than 1.25x
const MAX_PIXEL_RATIO = 0.75;
const FPS = 30;       // while the camera is moving (scroll / mouse)
const IDLE_FPS = 12;  // otherwise: only bells, flames and banner move

const canvas = document.getElementById("temple-bg");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function supportsWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { return false; }
}

if (canvas && supportsWebGL()) init();

function init() {
  // ---------------------------------------------------------------
  // Renderer, scene, camera
  // ---------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // the temple doesn't move relative to the sun: draw the shadow map once
  renderer.shadowMap.autoUpdate = false;

  const PAPER = 0xecdcb4;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(PAPER, 36, 85);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);

  // ---------------------------------------------------------------
  // Lights: warm sun + sky, plus flickering lamps
  // ---------------------------------------------------------------
  scene.add(new THREE.HemisphereLight(0xfff3d6, 0x7a5a32, 1.6));
  const sun = new THREE.DirectionalLight(0xffdfa8, 2.4);
  sun.position.set(10, 20, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 18, bottom: -10, near: 1, far: 60 });
  sun.shadow.bias = -0.0015;
  scene.add(sun);

  // ---------------------------------------------------------------
  // Materials: 3-step toon shading + ink outlines
  // ---------------------------------------------------------------
  const ramp = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;

  const toon = (color) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, side: THREE.DoubleSide });
  const M = {
    stone: toon(0xd8c197),
    stoneDark: toon(0xbfa071),
    brick: toon(0xa9583a),
    wood: toon(0x6b3f1d),
    woodLight: toon(0x8a5a2e),
    roof: toon(0x5e3a1e),
    gold: new THREE.MeshStandardMaterial({ color: 0xd2a043, metalness: 0.75, roughness: 0.32, side: THREE.DoubleSide }),
    dark: toon(0x2e1c0c),
  };
  const ink = new THREE.LineBasicMaterial({ color: 0x3a220e, transparent: true, opacity: 0.75 });

  const temple = new THREE.Group();
  scene.add(temple);

  /** Add a mesh (with ink outline) to a parent group. */
  function part(geo, mat, { x = 0, y = 0, z = 0, ry = 0, rx = 0, edges = true, parent = temple, shadow = true } = {}) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, 0);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    if (edges) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), ink));
    parent.add(mesh);
    return mesh;
  }

  /** A box stretched between two points (used for struts). */
  function beam(a, b, thick, mat) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const mesh = part(new THREE.BoxGeometry(thick, thick, dir.length()), mat,
      { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, edges: false });
    mesh.lookAt(b);
    return mesh;
  }

  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const SQ = Math.SQRT2;
  const faces = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2); // front, right, back, left

  // ---------------------------------------------------------------
  // Five-level stepped plinth
  // ---------------------------------------------------------------
  const STEP_H = 0.9;
  const plinth = [15, 12.8, 10.8, 9, 7.4];
  plinth.forEach((w, i) => {
    part(new THREE.BoxGeometry(w, STEP_H, w), i % 2 ? M.stoneDark : M.stone, { y: i * STEP_H + STEP_H / 2 });
    // thin brick band at the top of each level
    part(new THREE.BoxGeometry(w + 0.05, 0.12, w + 0.05), M.brick, { y: (i + 1) * STEP_H - 0.06, edges: false });
  });
  const topY = plinth.length * STEP_H;

  // central staircase on the front, climbing all five levels
  const STEPS = 18, rise = topY / STEPS;
  const stairFront = plinth[0] / 2 + 1.6, stairBack = plinth[4] / 2;
  const run = (stairFront - stairBack) / STEPS;
  for (let i = 0; i < STEPS; i++) {
    const h = (i + 1) * rise;
    part(new THREE.BoxGeometry(2.4, h, run + 0.01), M.stone,
      { y: h / 2, z: stairFront - (i + 0.5) * run, edges: i % 2 === 0 });
  }
  // side walls of the staircase
  [-1.35, 1.35].forEach((x) => {
    const g = new THREE.BoxGeometry(0.3, 0.5, Math.hypot(stairFront - stairBack, topY));
    const w = part(g, M.stoneDark, { x, y: topY / 2 + 0.25, z: (stairFront + stairBack) / 2 });
    w.rotation.x = Math.atan2(topY, stairFront - stairBack);
  });

  // pairs of guardian statues flanking the stairs, one pair per level
  for (let j = 0; j < 5; j++) {
    const y = (j + 0.5) * STEP_H + 0.25;
    const z = stairFront - (((j + 0.5) * STEP_H) / rise) * run;
    [-1.75, 1.75].forEach((x) => {
      part(new THREE.BoxGeometry(0.6, 0.35, 0.6), M.stoneDark, { x, y, z });
      // seated guardian: body + head, simplified
      part(new THREE.CylinderGeometry(0.16, 0.24, 0.55, 8), M.stone, { x, y: y + 0.45, z });
      part(new THREE.SphereGeometry(0.15, 10, 8), M.stone, { x, y: y + 0.82, z, edges: false });
    });
  }

  // ---------------------------------------------------------------
  // Temple tower: five storeys, each with a flared roof
  // ---------------------------------------------------------------
  const bells = [];

  // one shared geometry for every bell: cord + bell + leaf-shaped wind catcher
  const bellGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.012, 0.012, 0.32, 4).translate(0, -0.16, 0).toNonIndexed(),
    lathe([[0, 0], [0.05, -0.02], [0.09, -0.14], [0.14, -0.28], [0, -0.28]], 10).translate(0, -0.32, 0).toNonIndexed(),
    new THREE.PlaneGeometry(0.12, 0.18).translate(0, -0.72, 0).toNonIndexed(),
  ]);

  function bell(x, y, z) {
    const pivot = new THREE.Mesh(bellGeo, M.gold);
    pivot.position.set(x, y, z);
    pivot.userData.dynamic = true;
    temple.add(pivot);
    bells.push({ pivot, phase: Math.random() * Math.PI * 2, speed: 1.1 + Math.random() * 0.9 });
  }

  /** Carved door / window on each face of a storey. */
  function openings(b, y, h, level) {
    faces.forEach((a) => {
      const g = new THREE.Group();
      g.rotation.y = a;
      g.position.y = y;
      temple.add(g);
      if (level === 0) {
        // three-bay ground floor: central door between two windows
        [-1.3, 0, 1.3].forEach((x, k) => {
          const ww = k === 1 ? 0.95 : 0.75, wh = k === 1 ? 1.6 : 1.1;
          const wy = k === 1 ? 0.85 : 1.15;
          part(new THREE.BoxGeometry(ww + 0.3, wh + 0.3, 0.14), M.wood, { x, y: wy, z: b + 0.05, parent: g });
          part(new THREE.BoxGeometry(ww, wh, 0.06), M.dark, { x, y: wy, z: b + 0.11, parent: g, edges: false });
          // lattice bars
          for (let s = -1; s <= 1; s++) {
            part(new THREE.BoxGeometry(0.04, wh, 0.04), M.woodLight, { x: x + s * ww * 0.3, y: wy, z: b + 0.14, parent: g, edges: false });
          }
        });
      } else {
        const ww = Math.min(0.9, b * 0.6), wh = Math.min(0.7, h * 0.55);
        part(new THREE.BoxGeometry(ww + 0.25, wh + 0.25, 0.12), M.wood, { y: h * 0.5, z: b + 0.04, parent: g });
        part(new THREE.BoxGeometry(ww, wh, 0.05), M.dark, { y: h * 0.5, z: b + 0.1, parent: g, edges: false });
        part(new THREE.BoxGeometry(0.04, wh, 0.04), M.woodLight, { y: h * 0.5, z: b + 0.13, parent: g, edges: false });
        part(new THREE.BoxGeometry(ww, 0.04, 0.04), M.woodLight, { y: h * 0.5, z: b + 0.13, parent: g, edges: false });
      }
    });
  }

  /** Flared roof with struts underneath and bells along the eaves. */
  function roof(b, y, nextB, gilded) {
    const eave = b + 1.15;                // half-width of the eave
    const top = Math.max(nextB, 0.35);    // half-width where the next storey sits
    const R = eave * SQ, Rt = top * SQ;
    const geo = lathe([
      [R, 0], [R * 0.97, 0.06], [R * 0.86, 0.22], [(R + Rt) / 2, 0.55], [Rt * 1.05, 0.95], [Rt, 1.0], [0.001, 1.0],
    ], 4);
    part(geo, gilded ? M.gold : M.roof, { y, ry: Math.PI / 4 });
    // eave fascia board
    part(new THREE.BoxGeometry(eave * 2 + 0.05, 0.1, eave * 2 + 0.05), M.wood, { y: y - 0.02, edges: true });

    // carved struts (tunala): angled from the wall up to the eave
    faces.forEach((a) => {
      const c = Math.cos(a), s = Math.sin(a);
      const n = b > 1.8 ? 4 : b > 1.2 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : -1 + (2 * i) / (n - 1);
        const along = t * b * 0.75;
        // local (along, out) -> world, for this face
        const at = (along, out, yy) => new THREE.Vector3(along * c + out * s, yy, -along * s + out * c);
        beam(at(along, b, y - 1.0), at(along, b + 0.95, y - 0.05), 0.11, M.woodLight);
      }
    });

    // bells: corners + middle of each eave
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      bell(Math.cos(a) * eave * SQ * 0.97, y, Math.sin(a) * eave * SQ * 0.97);
      bell(Math.cos(faces[i]) * 0 + Math.sin(faces[i]) * eave, y, Math.cos(faces[i]) * eave);
    }
  }

  // storey half-widths and heights, bottom to top
  const storeys = [
    { b: 2.7, h: 2.6 },
    { b: 2.15, h: 1.35 },
    { b: 1.7, h: 1.15 },
    { b: 1.3, h: 1.0 },
    { b: 0.95, h: 0.85 },
  ];
  let y = topY;
  const roofYs = [];
  storeys.forEach((s, i) => {
    // platform under the ground storey
    if (i === 0) part(new THREE.BoxGeometry(s.b * 2 + 0.6, 0.25, s.b * 2 + 0.6), M.stoneDark, { y: y + 0.12 }), (y += 0.25);
    part(new THREE.BoxGeometry(s.b * 2, s.h, s.b * 2), M.brick, { y: y + s.h / 2 });
    // wooden beam band at the top of the wall
    part(new THREE.BoxGeometry(s.b * 2 + 0.08, 0.16, s.b * 2 + 0.08), M.wood, { y: y + s.h - 0.08, edges: false });
    openings(s.b, y, s.h, i);
    y += s.h;
    const next = storeys[i + 1];
    roofYs.push(y - 0.15);
    roof(s.b, y - 0.15, next ? next.b : 0.3, i === storeys.length - 1);
    y += 0.85; // next storey rises out of this roof
  });

  // golden pinnacle (gajur): stacked bell shapes, umbrella, finial
  const gy = y + 0.1;
  part(lathe([[0, 0], [0.55, 0], [0.5, 0.15], [0.35, 0.3], [0.42, 0.55], [0.3, 0.8], [0.12, 0.9], [0, 0.92]], 20), M.gold,
    { y: gy, edges: false });
  part(lathe([[0, 0], [0.3, 0], [0.26, 0.2], [0.14, 0.42], [0.18, 0.55], [0.08, 0.7], [0, 0.72]], 20), M.gold,
    { y: gy + 0.9, edges: false });
  part(new THREE.ConeGeometry(0.42, 0.22, 16, 1, true), M.gold, { y: gy + 1.75, edges: false });
  part(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), M.gold, { y: gy + 2.1, edges: false });
  part(new THREE.SphereGeometry(0.08, 10, 8), M.gold, { y: gy + 2.58, edges: false });

  // golden banner (pataka) hanging from the pinnacle down the front
  const patakaLen = 3.0;
  const patakaGeo = new THREE.PlaneGeometry(0.22, patakaLen, 1, 12);
  patakaGeo.translate(0, -patakaLen / 2, 0);
  // hung from the top eave, sloping out so it drapes over the lower roofs
  const pataka = part(patakaGeo, M.gold, { y: roofYs[roofYs.length - 1] + 0.05, z: storeys[4].b + 1.2, edges: false });
  pataka.rotation.x = -0.4;
  pataka.userData.dynamic = true;
  const patakaBase = patakaGeo.attributes.position.array.slice();

  // ---------------------------------------------------------------
  // Oil lamps (diyas) on the plinth with flickering flames.
  // Glowing flames instead of real lights: point lights are expensive.
  // ---------------------------------------------------------------
  const lamps = [];
  const flameGeo = new THREE.ConeGeometry(0.07, 0.3, 8);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff9a3a });
  const glowTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,170,70,0.9)");
    grd.addColorStop(1, "rgba(255,170,70,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const glowMat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false });
  const lampSpots = [
    [-3.2, topY, plinth[4] / 2 - 0.3], [3.2, topY, plinth[4] / 2 - 0.3],
    [-5.6, STEP_H * 2, plinth[2] / 2 - 0.3], [5.6, STEP_H * 2, plinth[2] / 2 - 0.3],
    [-2.6, 0, plinth[0] / 2 + 1.2], [2.6, 0, plinth[0] / 2 + 1.2],
  ];
  lampSpots.forEach(([x, ly, z]) => {
    part(new THREE.SphereGeometry(0.22, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.brick,
      { x, y: ly + 0.22, z, edges: false, shadow: false });
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(x, ly + 0.38, z);
    flame.userData.dynamic = true;
    temple.add(flame);
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(x, ly + 0.4, z);
    glow.scale.setScalar(1.1);
    glow.userData.dynamic = true;
    temple.add(glow);
    lamps.push({ flame, glow, phase: Math.random() * 10 });
  });

  // ---------------------------------------------------------------
  // Merge every static piece into one mesh per material, and all the
  // ink outlines into a single line object: hundreds of draw calls
  // become about ten.
  // ---------------------------------------------------------------
  (function mergeStatic() {
    temple.updateMatrixWorld(true);
    const byMat = new Map();
    const lines = [];
    const remove = [];
    (function walk(obj) {
      for (const child of obj.children) {
        if (child.userData.dynamic) continue;
        if (child.isMesh) {
          const g = (child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone()).applyMatrix4(child.matrixWorld);
          for (const name of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
          if (!byMat.has(child.material)) byMat.set(child.material, { geos: [], shadow: false });
          const entry = byMat.get(child.material);
          entry.geos.push(g);
          entry.shadow ||= child.castShadow;
          for (const l of child.children) {
            if (l.isLineSegments) lines.push(l.geometry.clone().applyMatrix4(l.matrixWorld));
          }
          remove.push(child);
        } else {
          walk(child);
        }
      }
    })(temple);
    remove.forEach((m) => m.parent.remove(m));
    for (const [mat, { geos, shadow }] of byMat) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      temple.add(mesh);
      geos.forEach((g) => g.dispose());
    }
    if (lines.length) temple.add(new THREE.LineSegments(mergeGeometries(lines), ink));
  })();
  renderer.shadowMap.needsUpdate = true;

  // soft contact shadow on the paper
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const TEMPLE_TOP = gy + 2.6;

  // ---------------------------------------------------------------
  // Camera motion: scroll orbits the temple, mouse tilts gently
  // ---------------------------------------------------------------
  const target = { angle: 0, height: 0, mx: 0, my: 0 };
  const cur = { angle: 0, height: 0, mx: 0, my: 0 };
  let progress = 0;

  let lastOpacity = "";
  const readScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    progress = max > 0 ? scrollY / max : 0;
    target.angle = -0.55 + progress * 1.5;
    target.height = progress;
    // faint behind the hero, stronger further down the page
    const op = (0.14 + Math.min(progress * 3, 1) * 0.4).toFixed(2);
    if (op !== lastOpacity) canvas.style.opacity = lastOpacity = op;
  };
  addEventListener("scroll", readScroll, { passive: true });
  addEventListener("mousemove", (e) => {
    target.mx = e.clientX / innerWidth - 0.5;
    target.my = e.clientY / innerHeight - 0.5;
  });

  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  addEventListener("resize", () => { resize(); if (reduceMotion) render(0); });

  const clock = new THREE.Clock();

  function render(t) {
    const k = reduceMotion ? 1 : 0.09;
    for (const key of Object.keys(cur)) cur[key] += (target[key] - cur[key]) * k;

    // narrow screens need the camera further back to fit the temple;
    // it starts far away behind the hero and comes closer as you scroll
    const aspect = camera.aspect;
    const radius = (aspect < 1 ? 54 + (1 - aspect) * 36 : 50) - Math.min(cur.height * 2.5, 1) * 8;
    const a = cur.angle + cur.mx * 0.25 + (reduceMotion ? 0 : t * 0.02);
    const camY = 8 + cur.my * -2.5 - cur.height * 3;
    camera.position.set(Math.sin(a) * radius, camY, Math.cos(a) * radius);
    // looking above the middle keeps the temple in the lower part of the screen
    camera.lookAt(0, TEMPLE_TOP * (aspect < 1 ? 0.45 : 0.5), 0);

    if (!reduceMotion) {
      for (const b of bells) {
        b.pivot.rotation.z = Math.sin(t * b.speed + b.phase) * 0.18;
        b.pivot.rotation.x = Math.cos(t * b.speed * 0.8 + b.phase) * 0.08;
      }
      for (const l of lamps) {
        const f = Math.sin(t * 9 + l.phase) * 0.5 + Math.sin(t * 23 + l.phase * 2) * 0.3;
        l.glow.scale.setScalar(1.1 + f * 0.15);
        l.flame.scale.set(1 + f * 0.1, 1 + f * 0.25, 1 + f * 0.1);
      }
      // banner ripples in the breeze, more towards its tail
      const pos = pataka.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const by = patakaBase[i * 3 + 1];
        const d = -by / patakaLen;
        pos.array[i * 3 + 2] = patakaBase[i * 3 + 2] + Math.sin(t * 2 + d * 5) * 0.12 * d;
      }
      pos.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }

  resize();
  readScroll();
  if (reduceMotion) {
    render(0);
    addEventListener("scroll", () => render(0), { passive: true });
  } else {
    // adaptive frame rate: full while the camera eases toward its target,
    // low when only the small details (bells, flames, banner) move
    let last = 0;
    const moving = () => {
      for (const key of Object.keys(cur)) if (Math.abs(target[key] - cur[key]) > 0.0015) return true;
      return false;
    };
    renderer.setAnimationLoop(() => {
      if (document.hidden) return;
      const t = clock.getElapsedTime();
      if (t - last < 1 / (moving() ? FPS : IDLE_FPS)) return;
      last = t;
      render(t);
    });
  }
}
