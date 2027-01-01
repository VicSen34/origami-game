/** Tunable numbers for input and the camera. Lengths in metres, angles in radians unless noted. */

export const GESTURE = {
  /** A press that moves less than this (CSS px) and ends sooner than tapMs is a tap. */
  tapPx: 8,
  tapMs: 250,
  /** Wheel delta (px) that zooms by a factor of e. */
  wheelPxPerE: 600,
} as const;

/**
 * Folding by hand (GDD §4.1, §4.2). Snap radii are measured on screen, so
 * zooming in makes aiming finer. These are the Principiante values; levels
 * come with figures (milestone 8).
 */
export const FOLD_INPUT = {
  snapPx: { touch: 24, mouse: 12 },
  /** Releasing within this distance of the start cancels the fold. */
  cancelPx: 14,
  /** How far over the flap is held while dragging (1 = flat down): raised a little so it reads as lifted. */
  holdT: 0.88,
  /** Vibration on snapping to a reference, ms (Android web and native builds). */
  hapticMs: 8,
  /** Loupe on touch: bubble size, magnification, and how far above the finger it floats (CSS px). */
  loupe: { sizePx: 132, magnification: 2, offsetPx: 96 },
  /** How long a feedback message stays on screen, ms. */
  toastMs: 2400,
} as const;

/** The next step drawn over the paper (Aprender), in CSS px. */
export const GUIDE = {
  /** The mouse snap radius: pressing inside the ring always takes hold. */
  grabRadiusPx: 12,
  /** How far an arrow bows out, as a share of its length. */
  arrowBow: 0.22,
  arrowHeadPx: 18,
  /** Dashes for valley, dash and dot for mountain, as in FOLD_OVERLAY. */
  valleyDash: '10 6',
  mountainDash: '12 5 2 5',
} as const;

/** Preview overlays drawn on the paper while folding, in metres. */
export const FOLD_OVERLAY = {
  /** Valley: dashes. Mountain: dash and dot (standard notation, readable without colour). */
  dash: 0.006,
  gap: 0.0025,
  dot: 0.001,
  lineWidth: 0.0009,
  valleyColor: 0x2f6fdb,
  mountainColor: 0xd2413a,
  /** Snap marker ring radius. */
  markerRadius: 0.0035,
  markerColor: 0xffd23f,
  /** Trazar line while it waits for a side. */
  pencilColor: 0x333333,
} as const;

export const CAMERA_RIG = {
  /** Narrow field of view (degrees), so layer outlines do not shift when seen from above (GDD §4.6). */
  fovDeg: 25,
  near: 0.01,
  far: 20,
  /** Orbit speed in radians per CSS pixel dragged. */
  radiansPerPx: 0.006,
  /**
   * Polar angle limits, measured from straight down onto the paper (0). The
   * camera can look straight down; it never goes below minHeight.
   */
  minPolar: 0,
  maxPolar: 1.35,
  /** The camera never goes below this height above the table. */
  minHeight: 0.04,
  /** Zoom limits, as distance from the paper's centre. */
  minDistance: 0.12,
  maxDistance: 1.6,
  /** Start-up view: slightly tilted so the table and the sheet's thickness read as 3D. */
  initialPolar: 0.42,
  initialAzimuth: 0,
  /** Seen from the side for a finished figure's display pose. */
  finalPolar: 1.2,
  /** Extra room around the sheet when fitting it to the screen at start-up. */
  fitMargin: 1.35,
} as const;
