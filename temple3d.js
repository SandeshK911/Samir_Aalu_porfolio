// ===================================================================
// 3D temple background (three.js)
// A Nepali Durbar Square: a tall five-roofed pagoda (in the style of
// Nyatapola) at the centre, a three-roofed temple, a stone shikhara
// temple with domed pavilions, a small shrine, a long palace wing with
// carved windows and a multi-roofed tower, and a king's pillar, all on
// brick paving, inside an old town of stone-paved streets and rows of
// Newar houses with carved windows and tiled roofs. Pagodas have stepped plinths with guarded staircases,
// carved struts (tunala), bells along the eaves, golden pinnacles
// (gajur); the main one has a hanging golden banner (pataka).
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
  // PCFSoftShadowMap was removed from three.js (it fell back to PCF with a warning)
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // the temple doesn't move relative to the sun: draw the shadow map once
  renderer.shadowMap.autoUpdate = false;

  const PAPER = 0xecdcb4;
  const scene = new THREE.Scene();
  // near/far are set in resize(), from how far the camera sits
  scene.fog = new THREE.Fog(PAPER, 60, 160);

  const camera = new THREE.PerspectiveCamera(34, 1, 1, 260);

  // ---------------------------------------------------------------
  // Lights: warm sun + sky, plus flickering lamps
  // ---------------------------------------------------------------
  scene.add(new THREE.HemisphereLight(0xfff3d6, 0x7a5a32, 1.6));
  const sun = new THREE.DirectionalLight(0xffdfa8, 2.4);
  sun.position.set(24, 46, 28);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -32, near: 1, far: 140 });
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

  // The whole square lives in one group. Each building is built in its
  // own sub-group (positioned and turned), then everything static is
  // merged below.
  const temple = new THREE.Group();
  const SCALE = 1;
  temple.scale.setScalar(SCALE);
  scene.add(temple);

  // the building currently being built: part() adds to it by default
  let P = temple;

  /** Add a mesh (with ink outline) to a parent group. */
  function part(geo, mat, { x = 0, y = 0, z = 0, ry = 0, rx = 0, edges = true, parent = P, shadow = true } = {}) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, 0);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    if (edges) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), ink));
    parent.add(mesh);
    return mesh;
  }

  /** Build a structure inside its own group at (x, z), turned by ry. */
  function building(x, z, ry, fn) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    temple.add(g);
    const prev = P;
    P = g;
    const out = fn();
    P = prev;
    return out;
  }

  /** A box stretched between two points, in the current group (struts). */
  const Z_AXIS = new THREE.Vector3(0, 0, 1);
  function beam(a, b, thick, mat) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const mesh = part(new THREE.BoxGeometry(thick, thick, dir.length()), mat,
      { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, edges: false });
    mesh.quaternion.setFromUnitVectors(Z_AXIS, dir.normalize());
    return mesh;
  }

  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const SQ = Math.SQRT2;
  const faces = [0, 1, 2, 3].map((i) => (i * Math.PI) / 2); // front, right, back, left

  // ---------------------------------------------------------------
  // Bells: markers now, one instanced mesh after the merge
  // ---------------------------------------------------------------
  const bellSpots = [];
  // one shared geometry for every bell: cord + bell + leaf-shaped wind catcher
  const bellGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.012, 0.012, 0.32, 4).translate(0, -0.16, 0).toNonIndexed(),
    lathe([[0, 0], [0.05, -0.02], [0.09, -0.14], [0.14, -0.28], [0, -0.28]], 10).translate(0, -0.32, 0).toNonIndexed(),
    new THREE.PlaneGeometry(0.12, 0.18).translate(0, -0.72, 0).toNonIndexed(),
  ]);
  function bell(x, y, z) {
    const o = new THREE.Object3D();
    o.position.set(x, y, z);
    P.add(o);
    bellSpots.push(o);
  }

  // ---------------------------------------------------------------
  // Pagoda (Newar multi-roofed temple)
  // ---------------------------------------------------------------

  /** Carved door / window on each face of a storey. */
  function openings(b, y, h, level) {
    faces.forEach((a) => {
      const g = new THREE.Group();
      g.rotation.y = a;
      g.position.y = y;
      P.add(g);
      if (level === 0) {
        // three-bay ground floor: central door between two windows
        const f = Math.min(1, b / 2.7);
        [-1.3, 0, 1.3].forEach((x0, k) => {
          const x = x0 * f;
          const ww = (k === 1 ? 0.95 : 0.75) * f, wh = (k === 1 ? 1.6 : 1.1) * f;
          const wy = (k === 1 ? 0.85 : 1.15) * f;
          part(box(ww + 0.3 * f, wh + 0.3 * f, 0.14), M.wood, { x, y: wy, z: b + 0.05, parent: g });
          part(box(ww, wh, 0.06), M.dark, { x, y: wy, z: b + 0.11, parent: g, edges: false });
          // lattice bars
          for (let s = -1; s <= 1; s++) {
            part(box(0.04, wh, 0.04), M.woodLight, { x: x + s * ww * 0.3, y: wy, z: b + 0.14, parent: g, edges: false });
          }
        });
        // gilded torana: the semicircular tympanum above the main door
        part(new THREE.CircleGeometry(0.72 * f, 24, 0, Math.PI), M.gold, { y: 1.82 * f, z: b + 0.13, parent: g, edges: false });
        part(box(1.6 * f, 0.1, 0.16), M.wood, { y: 1.8 * f, z: b + 0.08, parent: g });
      } else {
        // carved lattice windows (tikijhya): three on the wider storeys
        const n = b > 1.5 ? 3 : 1;
        const ww = n === 3 ? b * 0.38 : Math.min(0.9, b * 0.6), wh = Math.min(0.95, h * 0.55);
        for (let k = 0; k < n; k++) {
          const x = n === 1 ? 0 : (k - 1) * b * 0.62;
          part(box(ww + 0.22, wh + 0.22, 0.12), M.wood, { x, y: h * 0.5, z: b + 0.04, parent: g });
          part(box(ww, wh, 0.05), M.dark, { x, y: h * 0.5, z: b + 0.1, parent: g, edges: false });
          part(box(0.04, wh, 0.04), M.woodLight, { x, y: h * 0.5, z: b + 0.13, parent: g, edges: false });
          part(box(ww, 0.04, 0.04), M.woodLight, { x, y: h * 0.5, z: b + 0.13, parent: g, edges: false });
        }
      }
    });
  }

  /** Flared roof with struts underneath and bells along the eaves. */
  const ROOF_H = 1.3;
  function roof(b, y, nextB, gilded) {
    const eave = b + 1.15;                // half-width of the eave
    const top = Math.max(nextB, 0.35);    // half-width where the next storey sits
    const R = eave * SQ, Rt = top * SQ;
    const geo = lathe([
      [R, 0], [R * 0.97, 0.07], [R * 0.86, 0.27], [(R + Rt) / 2, 0.7], [Rt * 1.05, ROOF_H - 0.05], [Rt, ROOF_H], [0.001, ROOF_H],
    ], 4);
    part(geo, gilded ? M.gold : M.roof, { y, ry: Math.PI / 4 });
    // eave fascia board
    part(box(eave * 2 + 0.05, 0.1, eave * 2 + 0.05), M.wood, { y: y - 0.02 });

    // carved struts (tunala): angled from the wall up to the eave
    faces.forEach((a) => {
      const c = Math.cos(a), s = Math.sin(a);
      const n = b > 1.8 ? 4 : b > 1.2 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const t = -1 + (2 * i) / (n - 1);
        const along = t * b * 0.75;
        const at = (al, out, yy) => new THREE.Vector3(al * c + out * s, yy, -al * s + out * c);
        beam(at(along, b, y - 1.0), at(along, b + 0.95, y - 0.05), 0.11, M.woodLight);
      }
    });

    // bells: corners + middle of each eave
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      bell(Math.cos(a) * eave * SQ * 0.97, y, Math.sin(a) * eave * SQ * 0.97);
      bell(Math.sin(faces[i]) * eave, y, Math.cos(faces[i]) * eave);
    }
  }

  /** Golden pinnacle (gajur): stacked bell shapes, umbrella, finial. */
  function gajur(y, s) {
    const g = new THREE.Group();
    g.position.y = y;
    g.scale.setScalar(s);
    P.add(g);
    part(lathe([[0, 0], [0.55, 0], [0.5, 0.15], [0.35, 0.3], [0.42, 0.55], [0.3, 0.8], [0.12, 0.9], [0, 0.92]], 20), M.gold,
      { parent: g, edges: false });
    part(lathe([[0, 0], [0.3, 0], [0.26, 0.2], [0.14, 0.42], [0.18, 0.55], [0.08, 0.7], [0, 0.72]], 20), M.gold,
      { y: 0.9, parent: g, edges: false });
    part(new THREE.ConeGeometry(0.42, 0.22, 16, 1, true), M.gold, { y: 1.75, parent: g, edges: false });
    part(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), M.gold, { y: 2.1, parent: g, edges: false });
    part(new THREE.SphereGeometry(0.08, 10, 8), M.gold, { y: 2.58, parent: g, edges: false });
    return y + 2.66 * s;
  }

  /**
   * A pagoda on a stepped plinth with a guarded front staircase.
   * plinth: widths of the plinth levels, bottom to top
   * storeys: half-width b and height h of each storey, bottom to top
   */
  function pagoda({ plinth, stepH = 1, storeys, gajurScale = 1, stairs = true }) {
    plinth.forEach((w, i) => {
      part(box(w, stepH, w), i % 2 ? M.stoneDark : M.stone, { y: i * stepH + stepH / 2 });
      // thin brick band at the top of each level
      part(box(w + 0.05, 0.12, w + 0.05), M.brick, { y: (i + 1) * stepH - 0.06, edges: false });
    });
    const topY = plinth.length * stepH;

    if (stairs && plinth.length) {
      // central staircase on the front, climbing every level
      const sw = Math.max(1.6, plinth[0] * 0.16);
      const STEPS = Math.max(4, Math.round(topY / 0.26)), rise = topY / STEPS;
      const stairFront = plinth[0] / 2 + topY * 0.28, stairBack = plinth[plinth.length - 1] / 2;
      const run = (stairFront - stairBack) / STEPS;
      for (let i = 0; i < STEPS; i++) {
        const h = (i + 1) * rise;
        part(box(sw, h, run + 0.01), M.stone, { y: h / 2, z: stairFront - (i + 0.5) * run, edges: i % 2 === 0 });
      }
      // side walls of the staircase
      [-1, 1].forEach((side) => {
        const w = part(box(0.3, 0.5, Math.hypot(stairFront - stairBack, topY)), M.stoneDark,
          { x: side * (sw / 2 + 0.15), y: topY / 2 + 0.25, z: (stairFront + stairBack) / 2 });
        w.rotation.x = Math.atan2(topY, stairFront - stairBack);
      });
      // guardian statues flanking the stairs, one pair per level,
      // each pair smaller than the one below it
      const gs = sw / 2.4;
      plinth.forEach((_, j) => {
        const y = (j + 0.5) * stepH + 0.25;
        const z = stairFront - (((j + 0.5) * stepH) / rise) * run;
        const k = (1.35 - j * 0.13) * gs;
        [-1, 1].forEach((side) => {
          const x = side * (sw / 2 + 0.6 * gs);
          part(box(0.6 * k, 0.35, 0.6 * k), M.stoneDark, { x, y, z });
          part(new THREE.CylinderGeometry(0.16 * k, 0.24 * k, 0.55 * k, 8), M.stone, { x, y: y + 0.17 + 0.28 * k, z });
          part(new THREE.SphereGeometry(0.15 * k, 10, 8), M.stone, { x, y: y + 0.17 + 0.65 * k, z, edges: false });
        });
      });
    }

    let y = topY;
    const roofYs = [];
    storeys.forEach((s, i) => {
      // platform under the ground storey
      if (i === 0) part(box(s.b * 2 + 0.6, 0.25, s.b * 2 + 0.6), M.stoneDark, { y: y + 0.12 }), (y += 0.25);
      part(box(s.b * 2, s.h, s.b * 2), M.brick, { y: y + s.h / 2 });
      // wooden beam band at the top of the wall
      part(box(s.b * 2 + 0.08, 0.16, s.b * 2 + 0.08), M.wood, { y: y + s.h - 0.08, edges: false });
      openings(s.b, y, s.h, i);
      y += s.h;
      const next = storeys[i + 1];
      roofYs.push(y - 0.15);
      roof(s.b, y - 0.15, next ? next.b : 0.3, i === storeys.length - 1);
      y += ROOF_H - 0.15; // next storey rises out of this roof
    });
    const top = gajur(y + 0.1, gajurScale);
    return { topY, roofYs, top };
  }

  // ---------------------------------------------------------------
  // Shikhara: a stone temple with a curved spire and small domed
  // pavilions (chhatri) around it
  // ---------------------------------------------------------------
  function chhatri(x, y, z, s) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    P.add(g);
    part(box(1.2, 0.12, 1.2), M.stoneDark, { y: 0.06, parent: g });
    [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]].forEach(([px, pz]) =>
      part(new THREE.CylinderGeometry(0.06, 0.06, 0.7, 6), M.stone, { x: px, y: 0.47, z: pz, parent: g, edges: false }));
    part(box(1.25, 0.1, 1.25), M.stoneDark, { y: 0.87, parent: g });
    part(lathe([[0.62, 0], [0.62, 0.08], [0.52, 0.38], [0.28, 0.6], [0, 0.68]], 8), M.stone, { y: 0.92, parent: g });
    part(new THREE.SphereGeometry(0.07, 8, 6), M.gold, { y: 1.66, parent: g, edges: false });
  }

  function shikhara() {
    const steps = [10, 8.6, 7.4], sh = 0.8;
    steps.forEach((w, i) => part(box(w, sh, w), i % 2 ? M.stoneDark : M.stone, { y: i * sh + sh / 2 }));
    let y = steps.length * sh;
    // front steps
    for (let i = 0; i < 6; i++) {
      const h = ((i + 1) * y) / 6;
      part(box(1.8, h, 0.36), M.stone, { y: h / 2, z: 5 + 0.9 - (i + 0.5) * 0.36, edges: i % 2 === 0 });
    }
    // ground floor: stone core inside a pillared verandah
    const ver = 3.2;
    part(box(4.8, 3, 4.8), M.stone, { y: y + 1.5 });
    faces.forEach((a) => {
      const c = Math.cos(a), s = Math.sin(a);
      for (let i = 0; i < 5; i++) {
        const al = -ver + (i * ver) / 2;
        part(new THREE.CylinderGeometry(0.13, 0.16, 2.6, 8), M.stoneDark,
          { x: al * c + ver * s, y: y + 1.3, z: -al * s + ver * c, edges: false });
      }
      // dark doorway on each face of the core
      part(box(0.9, 1.7, 0.06), M.dark, { x: 2.42 * s, y: y + 0.85, z: 2.42 * c, ry: a, edges: false });
    });
    part(box(ver * 2 + 0.5, 0.35, ver * 2 + 0.5), M.stoneDark, { y: y + 2.78 });
    y += 2.95;
    // first ring of pavilions
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([cx, cz]) => chhatri(cx * 2.75, y, cz * 2.75, 1));
    [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([cx, cz]) => chhatri(cx * 2.9, y, cz * 2.9, 0.9));
    // second tier with smaller pavilions
    part(box(4.4, 1.3, 4.4), M.stone, { y: y + 0.65 });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([cx, cz]) => chhatri(cx * 1.85, y + 1.3, cz * 1.85, 0.7));
    y += 1.3;
    // curved spire, square in plan
    const R = 2.0 * SQ, H = 6.4;
    part(lathe([[R, 0], [R * 0.98, H * 0.25], [R * 0.9, H * 0.5], [R * 0.72, H * 0.7], [R * 0.45, H * 0.87],
      [R * 0.2, H * 0.97], [0.001, H]], 4), M.stone, { y, ry: Math.PI / 4 });
    // amalaka (ribbed stone disc) and golden kalasha
    part(new THREE.CylinderGeometry(0.7, 0.7, 0.32, 16), M.stoneDark, { y: y + H + 0.05 });
    part(lathe([[0, 0], [0.32, 0], [0.38, 0.25], [0.22, 0.5], [0.1, 0.7], [0.02, 1.0], [0, 1.02]], 16), M.gold,
      { y: y + H + 0.2, edges: false });
    return y + H + 1.2;
  }

  // ---------------------------------------------------------------
  // Palace: long brick wing with rows of carved windows, a projecting
  // latticed balcony (sajhya) and a tiled hip roof on struts
  // ---------------------------------------------------------------
  function palace(len, dep, floors) {
    part(box(len + 0.8, 0.4, dep + 0.8), M.stoneDark, { y: 0.2 });
    let y = 0.4;
    const fz = dep / 2; // front face
    floors.forEach((h, i) => {
      part(box(len, h, dep), M.brick, { y: y + h / 2 });
      part(box(len + 0.08, 0.16, dep + 0.08), M.wood, { y: y + h - 0.08, edges: false });
      const n = Math.floor(len / (i === 0 ? 3.4 : 2.3));
      for (let k = 0; k < n; k++) {
        const x = -len / 2 + ((k + 0.5) * len) / n;
        if (i === 0) {
          const gate = k === Math.floor(n / 2);
          const ww = gate ? 1.6 : 1.0, wh = gate ? 2.4 : 1.8;
          part(box(ww + 0.3, wh + 0.2, 0.14), M.wood, { x, y: y + wh / 2 + 0.1, z: fz + 0.05 });
          part(box(ww, wh, 0.06), M.dark, { x, y: y + wh / 2, z: fz + 0.11, edges: false });
          // the golden gate gets a large torana above it
          if (gate) part(new THREE.CircleGeometry(1.1, 24, 0, Math.PI), M.gold, { x, y: y + wh + 0.25, z: fz + 0.14, edges: false });
        } else if (i === floors.length - 1) {
          // projecting latticed balcony window
          part(box(1.6, 1.0, 0.55), M.wood, { x, y: y + h * 0.5, z: fz + 0.27 });
          part(box(1.3, 0.72, 0.05), M.dark, { x, y: y + h * 0.5, z: fz + 0.56, edges: false });
          for (let s = -2; s <= 2; s++) {
            part(box(0.04, 0.72, 0.04), M.woodLight, { x: x + s * 0.26, y: y + h * 0.5, z: fz + 0.59, edges: false });
          }
        } else {
          part(box(1.2, 1.2, 0.12), M.wood, { x, y: y + h * 0.5, z: fz + 0.04 });
          part(box(0.9, 0.9, 0.05), M.dark, { x, y: y + h * 0.5, z: fz + 0.1, edges: false });
          part(box(0.04, 0.9, 0.04), M.woodLight, { x, y: y + h * 0.5, z: fz + 0.13, edges: false });
          part(box(0.9, 0.04, 0.04), M.woodLight, { x, y: y + h * 0.5, z: fz + 0.13, edges: false });
        }
      }
      y += h;
    });
    // hip roof: a square pagoda roof stretched along the wing
    const eX = len / 2 + 1.1, eZ = dep / 2 + 1.1;
    const R = eZ * SQ, Rt = 0.4 * SQ;
    const geo = lathe([[R, 0], [R * 0.97, 0.07], [R * 0.85, 0.35], [(R + Rt) / 2, 1.2], [Rt, 2.1], [0.001, 2.1]], 4)
      .rotateY(Math.PI / 4).scale(eX / eZ, 1, 1);
    part(geo, M.roof, { y: y - 0.15 });
    part(box(eX * 2 + 0.05, 0.1, eZ * 2 + 0.05), M.wood, { y: y - 0.17 });
    // struts along front and back
    for (let x = -len / 2 + 0.8; x <= len / 2 - 0.8; x += 1.6) {
      [-1, 1].forEach((side) => beam(
        new THREE.Vector3(x, y - 1.1, side * fz), new THREE.Vector3(x, y - 0.2, side * (fz + 0.95)), 0.11, M.woodLight));
    }
    return y + 2;
  }

  // ---------------------------------------------------------------
  // King's pillar: a stone column with a gilded kneeling king under
  // a golden umbrella, facing the main temple
  // ---------------------------------------------------------------
  function pillar() {
    part(box(2.2, 0.5, 2.2), M.stoneDark, { y: 0.25 });
    part(box(1.6, 0.5, 1.6), M.stone, { y: 0.75 });
    part(new THREE.CylinderGeometry(0.28, 0.34, 7, 12), M.stone, { y: 4.5 });
    part(lathe([[0.3, 0], [0.55, 0.25], [0.6, 0.4], [0.001, 0.42]], 16), M.gold, { y: 8, edges: false });
    part(box(0.5, 0.3, 0.6), M.gold, { y: 8.57, edges: false });
    part(new THREE.CylinderGeometry(0.15, 0.22, 0.6, 10), M.gold, { y: 9.0, edges: false });
    part(new THREE.SphereGeometry(0.14, 10, 8), M.gold, { y: 9.42, edges: false });
    part(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6), M.gold, { y: 9.7, z: -0.2, edges: false });
    part(new THREE.ConeGeometry(0.5, 0.25, 16, 1, true), M.gold, { y: 10.15, z: -0.2, edges: false });
  }

  // ---------------------------------------------------------------
  // The square
  // ---------------------------------------------------------------

  // Brick paving in a basket-weave pattern, like the old squares of the
  // Kathmandu valley. The texture is drawn once into a canvas: every brick
  // gets its own shade, worn corners and grit; mortar joints are dark so
  // the same canvas doubles as a bump map that sinks them in. It runs
  // out to the horizon, where the fog melts it into the parchment.
  const PAVE = 130;
  const TILE = 5; // world units covered by one repeat of the texture
  const paveTex = (() => {
    const S = 1024, CELL = 128, J = 5; // px: texture, 2x2-brick cell, joint
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // mortar / packed earth between the bricks
    g.fillStyle = "#4e3a2a";
    g.fillRect(0, 0, S, S);
    const brick = (x, y, w, h) => {
      // terracotta in many fired shades, with a few dark over-fired ones
      const dark = rnd() < 0.12;
      const r = (dark ? 105 : 150) + rnd() * 45, gg = (dark ? 48 : 72) + rnd() * 30, b = (dark ? 30 : 44) + rnd() * 22;
      const x0 = x + J / 2, y0 = y + J / 2, w0 = w - J, h0 = h - J;
      g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`;
      g.beginPath();
      g.roundRect(x0, y0, w0, h0, 5);
      g.fill();
      // light falls across the face: brighter on one side, worn edges darker
      const grd = g.createLinearGradient(x0, y0, x0 + w0, y0 + h0);
      grd.addColorStop(0, "rgba(255,225,180,0.10)");
      grd.addColorStop(1, "rgba(40,20,10,0.16)");
      g.fillStyle = grd;
      g.fill();
      g.strokeStyle = "rgba(40,22,12,0.35)";
      g.lineWidth = 2;
      g.stroke();
      // grit, pits and dust
      for (let i = 0; i < 70; i++) {
        const px = x0 + rnd() * w0, py = y0 + rnd() * h0, s = 0.6 + rnd() * 1.8;
        g.fillStyle = rnd() < 0.5 ? `rgba(30,15,8,${0.15 + rnd() * 0.25})` : `rgba(230,200,160,${0.08 + rnd() * 0.15})`;
        g.fillRect(px, py, s, s);
      }
      // the odd hairline crack
      if (rnd() < 0.2) {
        g.strokeStyle = "rgba(35,18,10,0.5)";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x0 + rnd() * w0, y0);
        g.lineTo(x0 + rnd() * w0, y0 + h0);
        g.stroke();
      }
    };
    for (let i = 0; i < S / CELL; i++) {
      for (let j = 0; j < S / CELL; j++) {
        const x = i * CELL, y = j * CELL, half = CELL / 2;
        if ((i + j) % 2 === 0) { brick(x, y, CELL, half); brick(x, y + half, CELL, half); }
        else { brick(x, y, half, CELL); brick(x + half, y, half, CELL); }
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  })();
  const paveColor = paveTex.clone();
  paveColor.colorSpace = THREE.SRGBColorSpace;
  // Lambert, not Standard: the paving covers most of the screen and is
  // matte anyway, so the cheaper diffuse shader looks the same
  const paveMat = new THREE.MeshLambertMaterial({
    map: paveColor,
    bumpMap: paveTex,
    bumpScale: 2.5,
  });
  /** Texture coordinates from world x/z, so textures line up across pieces. */
  function worldUV(geo, tile) {
    const pos = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / tile, pos.getZ(i) / tile);
    uv.needsUpdate = true;
    return geo;
  }
  part(worldUV(box(PAVE * 2, 0.2, PAVE * 2), TILE), paveMat, { y: -0.1, edges: false, shadow: false });

  // main temple: five roofs on a five-level plinth, banner and oil lamps
  const patakaLen = 4.2;
  let pataka;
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
  // oil lamps (diyas): glowing flames instead of real lights, which are expensive
  function lamp(x, ly, z) {
    part(new THREE.SphereGeometry(0.22, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.brick,
      { x, y: ly + 0.22, z, edges: false, shadow: false });
    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(x, ly + 0.38, z);
    flame.userData.dynamic = true;
    P.add(flame);
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(x, ly + 0.4, z);
    glow.scale.setScalar(1.1);
    glow.userData.dynamic = true;
    P.add(glow);
    lamps.push({ flame, glow, phase: Math.random() * 10 });
  }

  const main = building(0, 0, 0, () => {
    const plinth = [15, 12.8, 10.8, 9, 7.4], STEP_H = 1.15;
    const info = pagoda({
      plinth, stepH: STEP_H, gajurScale: 1.5,
      storeys: [{ b: 2.7, h: 3.0 }, { b: 2.15, h: 1.75 }, { b: 1.7, h: 1.5 }, { b: 1.3, h: 1.3 }, { b: 0.95, h: 1.1 }],
    });
    // golden banner (pataka) hung from the top eave, sloping out over the lower roofs
    const patakaGeo = new THREE.PlaneGeometry(0.22, patakaLen, 1, 12);
    patakaGeo.translate(0, -patakaLen / 2, 0);
    pataka = part(patakaGeo, M.gold, { y: info.roofYs[info.roofYs.length - 1] + 0.05, z: 0.95 + 1.2, edges: false });
    pataka.rotation.x = -0.4;
    pataka.userData.dynamic = true;
    [
      [-3.2, info.topY, plinth[4] / 2 - 0.3], [3.2, info.topY, plinth[4] / 2 - 0.3],
      [-5, STEP_H * 2, plinth[2] / 2 - 0.3], [5, STEP_H * 2, plinth[2] / 2 - 0.3],
      [-2.6, 0, plinth[0] / 2 + 1.2], [2.6, 0, plinth[0] / 2 + 1.2],
    ].forEach(([x, ly, z]) => lamp(x, ly, z));
    return info;
  });
  const patakaBase = pataka.geometry.attributes.position.array.slice();

  // three-roofed temple, front left
  building(-17, 4, 0, () => pagoda({
    plinth: [8, 6.8, 5.7], stepH: 0.85,
    storeys: [{ b: 2.0, h: 2.4 }, { b: 1.5, h: 1.4 }, { b: 1.05, h: 1.15 }],
  }));
  // stone shikhara temple, front right
  building(17, 4, 0, shikhara);
  // small two-roofed shrine, back right, facing the centre
  building(18, -8.5, -Math.PI / 2, () => pagoda({
    plinth: [6, 5], stepH: 0.7,
    storeys: [{ b: 1.6, h: 2.0 }, { b: 1.1, h: 1.2 }],
  }));
  // palace wing along the back, with its multi-roofed tower at the left end
  building(2, -17, 0, () => palace(44, 6, [3.4, 2.6, 2.4]));
  building(-23.5, -16, 0, () => pagoda({
    plinth: [], stairs: false, gajurScale: 1.1,
    storeys: [{ b: 2.6, h: 6.2 }, { b: 2.6, h: 2.0 }, { b: 2.1, h: 1.7 }, { b: 1.6, h: 1.4 }, { b: 1.1, h: 1.2 }],
  }));
  // king's pillar in front of the main temple, turned to face it
  building(7.5, 11, Math.PI + 0.6, pillar);

  // ---------------------------------------------------------------
  // The old town around the square: stone-paved streets on a grid,
  // raised brick blocks with curbs, and rows of Newar houses facing
  // the streets, with a white stupa (chaitya) in some courtyards.
  // Houses are hundreds of small boxes, so they are not built as
  // separate meshes: their pieces are collected here and drawn as a
  // handful of instanced meshes after the merge below.
  // ---------------------------------------------------------------
  const city = { wall: [], wood: [], dark: [], roof: [] };
  {
    let seed = 20261219;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    const range = (a, b) => a + rnd() * (b - a);

    // stone slabs for the streets: irregular courses of grey-brown stone
    const roadTex = (() => {
      const S = 512, c = document.createElement("canvas");
      c.width = c.height = S;
      const g = c.getContext("2d");
      g.fillStyle = "#3b342c";
      g.fillRect(0, 0, S, S);
      const rows = 6, rh = S / rows;
      for (let r = 0; r < rows; r++) {
        let x = -rnd() * 60;
        while (x < S) {
          const w = 50 + rnd() * 70;
          const v = 105 + rnd() * 40, warm = rnd() * 14;
          g.fillStyle = `rgb(${(v + warm) | 0},${(v + warm * 0.4) | 0},${(v - 8) | 0})`;
          // draw wrapped so the texture tiles
          for (const dx of [0, S]) {
            g.beginPath();
            g.roundRect(x + 2 - dx, r * rh + 2, w - 4, rh - 4, 6);
            g.fill();
          }
          for (let i = 0; i < 40; i++) {
            g.fillStyle = rnd() < 0.5 ? "rgba(20,15,10,0.25)" : "rgba(230,220,200,0.12)";
            g.fillRect((x + rnd() * w) % S, r * rh + rnd() * rh, 1.5, 1.5);
          }
          x += w;
        }
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = renderer.capabilities.getMaxAnisotropy();
      return t;
    })();
    const roadColor = roadTex.clone();
    roadColor.colorSpace = THREE.SRGBColorSpace;
    const roadMat = new THREE.MeshLambertMaterial({ map: roadColor, bumpMap: roadTex, bumpScale: 2 });

    // street centre lines; the middle cell is the Durbar Square itself
    const X = [-95, -65, -35, 31, 61, 91], Z = [-87, -57, -27, 19, 49, 79], RW = 6;
    for (const x of X) part(worldUV(box(RW, 0.05, PAVE * 2).translate(x, 0.025, 0), 4), roadMat, { edges: false, shadow: false });
    for (const z of Z) part(worldUV(box(PAVE * 2, 0.05, RW).translate(0, 0.025, z), 4), roadMat, { edges: false, shadow: false });

    const SLAB = 0.18; // blocks are raised above the street: the curb
    const C = (hex) => new THREE.Color(hex);
    const bricks = [0x9b4a2e, 0xa65532, 0x8c4029, 0xb0603c, 0x7f3a26, 0x9a5236];
    const plasters = [0xe6dcc6, 0xd9c49a, 0xcfae84, 0xe9e2d0];
    const woods = [0x5a3418, 0x4a2a12, 0x6b3f1d, 0x3f2410];
    const tiles = [0x7a3b22, 0x6a3320, 0x84442a, 0x5c2f1c, 0x704030];

    /** One Newar house, front facing local +z, rotated ry, base on the block. */
    function house(hx, hz, ry, w, d, floors) {
      const cs = Math.cos(ry), sn = Math.sin(ry);
      const e = new THREE.Euler(), q = new THREE.Quaternion(), m = new THREE.Matrix4();
      const add = (kind, lx, ly, lz, sx, sy, sz, color, rx = 0, ryl = 0) => {
        e.set(rx, ry + ryl, 0, "YXZ");
        m.compose(
          new THREE.Vector3(hx + lx * cs + lz * sn, SLAB + ly, hz - lx * sn + lz * cs),
          q.setFromEuler(e), new THREE.Vector3(sx, sy, sz));
        city[kind].push({ m: m.clone(), c: color });
      };
      const H0 = 2.8, HF = 2.4, H = H0 + (floors - 1) * HF;
      const plaster = rnd() < 0.2;
      const wall = C(plaster ? pick(plasters) : pick(bricks));
      const wood = C(pick(woods)), dark = C(0x1c120b);
      add("wall", 0, H / 2, 0, w, H, d, wall);
      add("wood", 0, 0.2, 0, w + 0.14, 0.4, d + 0.14, C(0x5b4a3a)); // stone base course
      const n = Math.max(1, Math.round(w / 2.3));
      for (let f = 0; f < floors; f++) {
        const y = f === 0 ? 0 : H0 + (f - 1) * HF, fh = f === 0 ? H0 : HF;
        add("wood", 0, y + fh - 0.09, 0, w + 0.12, 0.18, d + 0.12, wood); // floor beam band
        for (const side of [1, -1]) {
          const z = side * (d / 2), ryl = side > 0 ? 0 : Math.PI;
          for (let k = 0; k < n; k++) {
            const x = (-w / 2 + ((k + 0.5) * w) / n) * side, bay = w / n;
            if (f === 0) {
              // shop doors on the ground floor
              const bw = Math.min(1.5, bay - 0.5);
              add("wood", x, 1.05, z + side * 0.04, bw + 0.24, 2.1, 0.1, wood, 0, ryl);
              add("dark", x, 1.0, z + side * 0.08, bw, 1.85, 0.06, dark, 0, ryl);
            } else if (f === floors - 1 && floors >= 3) {
              // projecting latticed window bay (sajhya) on the top floor
              const bw = Math.max(1.0, bay - 0.5);
              add("wood", x, y + 1.15, z + side * 0.22, bw, 1.2, 0.44, wood, 0, ryl);
              add("dark", x, y + 1.15, z + side * 0.45, bw - 0.3, 0.85, 0.04, dark, 0, ryl);
            } else {
              // carved window (frame + dark lattice)
              add("wood", x, y + 1.2, z + side * 0.04, 1.0, 1.2, 0.1, wood, 0, ryl);
              add("dark", x, y + 1.2, z + side * 0.08, 0.68, 0.85, 0.05, dark, 0, ryl);
            }
          }
        }
      }
      // tiled gable roof, ridge along the street, with deep eaves on struts
      add("roof", 0, H, 0, w + 0.9, Math.max(1.4, d * 0.28), d + 1.6, C(pick(tiles)));
      for (const side of [1, -1]) {
        for (let k = 0; k <= n; k++) {
          const x = -w / 2 + 0.3 + ((w - 0.6) * k) / n;
          add("wood", x, H - 0.45, side * (d / 2 + 0.33), 0.1, 0.1, 1.05, wood,
            -Math.atan2(0.85, 0.65), side > 0 ? 0 : Math.PI);
        }
      }
    }

    /** Fill a row from a to b with houses of varied width (callback places each). */
    const row = (a, b, place) => {
      let p = a;
      while (b - p > 0.01) {
        let w = range(4.2, 7.2);
        if (b - p - w < 3.5) w = b - p; // last house takes the rest
        place(p + w / 2, w);
        p += w;
      }
    };
    const floorsFor = () => (rnd() < 0.2 ? 2 : rnd() < 0.7 ? 3 : 4);

    for (let i = 0; i < X.length - 1; i++) {
      for (let j = 0; j < Z.length - 1; j++) {
        const x0 = X[i] + RW / 2, x1 = X[i + 1] - RW / 2, z0 = Z[j] + RW / 2, z1 = Z[j + 1] - RW / 2;
        if (i === 2 && j === 2) continue; // the square
        part(worldUV(box(x1 - x0, SLAB, z1 - z0).translate((x0 + x1) / 2, SLAB / 2, (z0 + z1) / 2), TILE),
          paveMat, { edges: false, shadow: false });
        const m = 0.5, D = 7.5; // setback from the curb, house depth
        const bx0 = x0 + m, bx1 = x1 - m, bz0 = z0 + m, bz1 = z1 - m;
        row(bx0, bx1, (x, w) => house(x, bz1 - D / 2, 0, w, D, floorsFor()));
        row(bx0, bx1, (x, w) => house(x, bz0 + D / 2, Math.PI, w, D, floorsFor()));
        row(bz0 + D, bz1 - D, (z, w) => house(bx1 - D / 2, z, Math.PI / 2, w, D, floorsFor()));
        row(bz0 + D, bz1 - D, (z, w) => house(bx0 + D / 2, z, -Math.PI / 2, w, D, floorsFor()));
        // a stupa in the courtyard of some blocks
        if (rnd() < 0.45) building((bx0 + bx1) / 2, (bz0 + bz1) / 2, 0, () => chaitya(SLAB));
      }
    }
  }

  /** A small white stupa: stepped base, dome, gilded harmika and spire. */
  function chaitya(y0) {
    part(box(2.4, 0.3, 2.4), M.stoneDark, { y: y0 + 0.15 });
    part(box(1.9, 0.3, 1.9), M.stone, { y: y0 + 0.45 });
    part(new THREE.SphereGeometry(0.85, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.stone, { y: y0 + 0.6, edges: false });
    part(box(0.55, 0.4, 0.55), M.gold, { y: y0 + 1.6, edges: false });
    part(new THREE.ConeGeometry(0.3, 1.1, 12), M.gold, { y: y0 + 2.35, edges: false });
  }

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

  // every bell in the square is one instance of a single mesh
  temple.updateMatrixWorld(true);
  const toSquare = new THREE.Matrix4().copy(temple.matrixWorld).invert();
  const bells = bellSpots.map((o) => {
    const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(toSquare);
    o.parent.remove(o);
    return { p, phase: Math.random() * Math.PI * 2, speed: 1.1 + Math.random() * 0.9 };
  });
  const bellMesh = new THREE.InstancedMesh(bellGeo, M.gold, bells.length);
  bellMesh.frustumCulled = false;
  temple.add(bellMesh);
  const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
  function swingBells(t) {
    bells.forEach((b, i) => {
      _e.set(Math.cos(t * b.speed * 0.8 + b.phase) * 0.08, 0, Math.sin(t * b.speed + b.phase) * 0.18);
      _m.compose(b.p, _q.setFromEuler(_e), ONE);
      bellMesh.setMatrixAt(i, _m);
    });
    bellMesh.instanceMatrix.needsUpdate = true;
  }
  swingBells(0);

  // the town's houses: one instanced mesh per kind of piece
  {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    // gable roof, 1 x 1 x 1: ridge along x at the top, eaves at the bottom
    const roofGeo = (() => {
      const v = [
        -0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 1, 0, -0.5, 0, 0.5, 0.5, 1, 0, -0.5, 1, 0, // front slope
        0.5, 0, -0.5, -0.5, 0, -0.5, -0.5, 1, 0, 0.5, 0, -0.5, -0.5, 1, 0, 0.5, 1, 0, // back slope
        -0.5, 0, -0.5, -0.5, 0, 0.5, -0.5, 1, 0, // gable ends
        0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 1, 0,
      ];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
      geo.computeVertexNormals();
      return geo;
    })();
    // thousands of matte pieces: the cheap diffuse shader is enough
    const mat = (o) => new THREE.MeshLambertMaterial({ color: 0xffffff, ...o });
    const kinds = {
      wall: [unitBox, mat(), true],
      wood: [unitBox, mat(), false],
      dark: [unitBox, mat(), false],
      roof: [roofGeo, mat({ side: THREE.DoubleSide }), true],
    };
    for (const [kind, [geo, material, castShadow]] of Object.entries(kinds)) {
      const list = city[kind];
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(geo, material, list.length);
      list.forEach((it, i) => { im.setMatrixAt(i, it.m); im.setColorAt(i, it.c); });
      im.castShadow = castShadow;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      temple.add(im);
    }
  }

  // world-space height of the finial tip
  const TEMPLE_TOP = main.top * SCALE;


  // ---------------------------------------------------------------
  // Motion setting. On: the camera drifts, orbits as you scroll and
  // tilts with the mouse; bells, flames and banner move. Off: the
  // camera eases round to face the front of the square and stays
  // there, the details freeze, and nothing is drawn again except on a
  // resize. The choice is remembered; the default follows
  // prefers-reduced-motion.
  // ---------------------------------------------------------------
  const MOTION_KEY = "durbar-motion";
  let motionOn = (() => {
    try {
      const saved = localStorage.getItem(MOTION_KEY);
      if (saved) return saved === "on";
    } catch { /* storage blocked: fall back to the system setting */ }
    return !reduceMotion;
  })();

  // ---------------------------------------------------------------
  // Camera pose. angle: orbit around the square (0 = the front, where
  // the main temple's stairs face); height: scroll progress (lowers and
  // brings in the camera); mx / my: mouse tilt; spin: the slow drift.
  // ---------------------------------------------------------------
  const FRONT = { angle: 0, height: 0, mx: 0, my: 0, spin: 0 };
  const target = { ...FRONT };
  const cur = { ...FRONT };
  const KEYS = Object.keys(cur);
  let mouseX = 0, mouseY = 0;

  let lastOpacity = "";
  const readScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    const progress = max > 0 ? scrollY / max : 0;
    // soft behind the hero text, stronger further down the page
    const op = (0.24 + Math.min(progress * 3, 1) * 0.34).toFixed(2);
    if (op !== lastOpacity) canvas.style.opacity = lastOpacity = op;
    return progress;
  };
  /** Where the camera should be: following scroll and mouse, or the front view. */
  function aim() {
    const progress = readScroll();
    if (!motionOn) { Object.assign(target, FRONT); return; }
    target.angle = -0.55 + progress * 1.5;
    target.height = progress;
    target.mx = mouseX;
    target.my = mouseY;
  }
  addEventListener("scroll", aim, { passive: true });
  addEventListener("mousemove", (e) => {
    mouseX = e.clientX / innerWidth - 0.5;
    mouseY = e.clientY / innerHeight - 0.5;
    if (motionOn) { target.mx = mouseX; target.my = mouseY; }
  }, { passive: true });

  // Fit the square to the screen: on wide screens the whole square
  // (about 58 units across) spans the width; narrow screens fit less of
  // it so the main temple doesn't shrink to nothing.
  const HALF_FOV = THREE.MathUtils.degToRad(camera.fov / 2);
  let fitRadius = 55;
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const aspect = camera.aspect;
    const fitW = 30 + 28 * THREE.MathUtils.clamp((aspect - 0.45) / (1.3 - 0.45), 0, 1);
    fitRadius = fitW / 2 / (Math.tan(HALF_FOV) * aspect);
    // the far paving (its edge is PAVE units past the centre) fades out
    // completely into the paper
    scene.fog.near = fitRadius * 0.95;
    scene.fog.far = fitRadius + PAVE * 0.7;
  };
  addEventListener("resize", () => { resize(); if (!looping) render(); });

  // animation time for bells, flames and banner: only advances while
  // motion is on, so they freeze in place when it is turned off
  let animT = 0;
  // drift time: restarts from 0 each time motion comes back on, so the
  // camera sets off from the front view instead of swinging round
  let driftT = 0;
  // ease the camera to its new pose (false: jump straight there)
  let easing = true;

  function render() {
    const k = easing ? 0.09 : 1;
    for (const key of KEYS) cur[key] += (target[key] - cur[key]) * k;

    // the camera sits where the square fills the screen, and comes in
    // a little as you scroll
    const radius = fitRadius * (1 - Math.min(cur.height * 2.5, 1) * 0.12);
    const a = cur.angle + cur.spin + cur.mx * 0.25;
    // a raised viewpoint, above the town's rooftops: streets and houses
    // fill the bottom of the screen, the temples' pinnacles the top
    const camY = radius * 0.36 + cur.my * -3 - cur.height * 4;
    camera.position.set(Math.sin(a) * radius, camY, Math.cos(a) * radius);
    camera.lookAt(0, TEMPLE_TOP * 0.42, 0);

    if (motionOn) {
      const t = animT;
      swingBells(t);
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

  // Render loop with an adaptive frame rate: full while the camera eases
  // toward its target, low when only the small details move. With motion
  // off it runs only until the camera has settled on the front view.
  const clock = new THREE.Clock();
  let last = 0, prev = 0, looping = false;
  const moving = () => {
    for (const key of KEYS) if (Math.abs(target[key] - cur[key]) > 0.0015) return true;
    return false;
  };
  function tick() {
    const now = clock.getElapsedTime();
    if (document.hidden) { prev = now; return; }
    const isMoving = moving();
    if (now - last < 1 / (isMoving ? FPS : IDLE_FPS)) return;
    // cap the step so coming back to the tab doesn't jump the animation
    const dt = Math.min(now - prev, 0.1);
    prev = last = now;
    if (motionOn) {
      animT += dt;
      driftT += dt;
      target.spin = driftT * 0.02;
    }
    render();
    if (!motionOn && !isMoving) stopLoop(); // settled: a still picture from now on
  }
  function startLoop() {
    if (looping) return;
    looping = true;
    prev = last = clock.getElapsedTime();
    renderer.setAnimationLoop(tick);
  }
  function stopLoop() {
    looping = false;
    renderer.setAnimationLoop(null);
  }

  function setMotion(on, { save = true, instant = false } = {}) {
    motionOn = on;
    if (save) try { localStorage.setItem(MOTION_KEY, on ? "on" : "off"); } catch { /* not saved */ }
    updateButton();
    if (!on) {
      // fold the drift into the orbit angle, then take the shortest way
      // round to the front
      const a = cur.angle + cur.spin;
      cur.angle = Math.atan2(Math.sin(a), Math.cos(a));
      cur.spin = 0;
    } else {
      driftT = 0;
    }
    easing = !instant;
    aim();
    if (instant) { render(); if (on) startLoop(); return; }
    startLoop();
  }

  // the toggle button lives in the page; show it only once the scene works
  const button = document.getElementById("motion-toggle");
  function updateButton() {
    if (!button) return;
    button.setAttribute("aria-pressed", String(motionOn));
    button.querySelector(".motion-state").textContent = motionOn ? "On" : "Off";
    button.title = motionOn
      ? "Stop the Durbar Square background and face the front"
      : "Animate the Durbar Square background";
  }
  if (button) {
    button.hidden = false;
    button.addEventListener("click", () => setMotion(!motionOn));
  }

  resize();
  // starting with motion off: show the front view straight away
  setMotion(motionOn, { save: false, instant: !motionOn });
}
