// ===================================================================
// Character rig configuration.
// All coordinates are pixels in the source illustration
// (public/samir-anime.webp, 1199 x 1312, y pointing down).
// The layers in public/anime/ were cut from it (scripts/cut-rig-layers.ps1)
// and converted to WebP (npm run images).
// ===================================================================

export const IMAGE = { w: 1199, h: 1312, src: "/samir-anime.webp" } as const;

export interface Box { x: number; y: number; w: number; h: number }

export const LAYERS = {
  body: { src: "/anime/anime-body.webp", x: 0, y: 0, w: 1199, h: 1312 },
  head: { src: "/anime/anime-head.webp", x: 250, y: 20, w: 720, h: 860 },
  browL: { src: "/anime/anime-brow-l.webp", x: 426, y: 366, w: 173, h: 69 },
  browR: { src: "/anime/anime-brow-r.webp", x: 602, y: 352, w: 199, h: 78 },
  mouth: { src: "/anime/anime-mouth.webp", x: 500, y: 560, w: 230, h: 122 },
} as const;

/** Head rotates about the middle of the neck. */
export const HEAD_PIVOT = { x: 620, y: 800 } as const;
/** Centre of the face, used for depth (turn parallax) and hair weighting. */
export const FACE = { cx: 615, cy: 505, rx: 180, ry: 235 } as const;
export const MOUTH_CENTRE = { x: 615, y: 622 } as const;

/** Eye opening: two corners and the control points of the upper and lower lid curves. */
export interface EyeShape {
  l: [number, number];
  r: [number, number];
  top: [number, number];
  bottom: [number, number];
  iris: { x: number; y: number; r: number };
  sclera: string;
  lid: string;
}

export const EYES: { left: EyeShape; right: EyeShape } = {
  left: {
    l: [486, 448], r: [557, 451], top: [520, 431], bottom: [520, 459],
    iris: { x: 518, y: 447, r: 13.5 },
    sclera: "#f4efeb", lid: "#f7ae7e",
  },
  right: {
    l: [668, 445], r: [752, 446], top: [708, 424], bottom: [708, 461],
    iris: { x: 703, y: 444, r: 14 },
    sclera: "#f4efeb", lid: "#fab587",
  },
};

/** Motion limits in source pixels (scaled by the intensity prop). */
export const LIMITS = {
  gazeX: 6,
  gazeY: 2.5,
  turnPx: 9,    // how far the centre of the face shifts on a full head turn
  nodPx: 7,
  hairPx: 4,
  breathPx: 2.2,
} as const;

// -------------------------------------------------------------------
// Expressions
// -------------------------------------------------------------------
export type Expression =
  | "neutral" | "happy" | "curious" | "thinking" | "surprised" | "greeting" | "focused";

export interface ExpressionPose {
  /** Brow lift in px; negative raises the brow. */
  browL: number;
  browR: number;
  /** Brow tilt in radians; positive lowers the inner end (frown). */
  tiltL: number;
  tiltR: number;
  /** Upper lid lowering, 0 open .. 1 closed. */
  lid: number;
  mouthSX: number;
  mouthSY: number;
  /** Head roll (radians), pitch bias (-1 up .. 1 down) and gaze bias (px). */
  roll: number;
  pitch: number;
  gazeX: number;
  gazeY: number;
}

const base: ExpressionPose = {
  browL: 0, browR: 0, tiltL: 0, tiltR: 0, lid: 0,
  mouthSX: 1, mouthSY: 1, roll: 0, pitch: 0, gazeX: 0, gazeY: 0,
};

export const EXPRESSIONS: Record<Expression, ExpressionPose> = {
  neutral: base,
  happy: { ...base, browL: -2.5, browR: -2.5, lid: 0.14, mouthSX: 1.04, mouthSY: 1.03, roll: 0.025 },
  curious: { ...base, browL: -6, browR: -1.5, tiltL: -0.04, roll: 0.06, mouthSX: 1.01 },
  thinking: { ...base, browL: 1, browR: -3.5, tiltL: 0.05, lid: 0.22, roll: -0.035, pitch: -0.15, gazeX: -4, gazeY: -2 },
  surprised: { ...base, browL: -8, browR: -8, mouthSY: 1.07, pitch: -0.1 },
  greeting: { ...base, browL: -4.5, browR: -4.5, lid: 0.12, mouthSX: 1.05, mouthSY: 1.04, roll: 0.05 },
  focused: { ...base, browL: 2, browR: 2, tiltL: 0.045, tiltR: 0.045, lid: 0.28, pitch: 0.08 },
};
