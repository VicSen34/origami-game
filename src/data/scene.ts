/** Tunable numbers for the table scene. Lengths in metres; colours as 0xRRGGBB. */

/** A standard 15 cm square of origami paper. */
export const PAPER = {
  size: 0.15,
  /** Gap between the sheet and the table top, so the two never z-fight. */
  lift: 0.0004,
  /**
   * Height of one layer above the one it lies on. Real kami is about 0.08 mm;
   * this is exaggerated so layers read and never z-fight (architecture §4.1).
   */
  layerGap: 0.00035,
  /** Segments of the half-tube drawn round a folded edge, closing the gap between its two layers. */
  bendSegments: 6,
  /** Crease texture: canvas size (px), line width (px), darkness of folded creases, of marks and of borders. */
  creaseTextureSize: 1024,
  creaseWidth: 2.5,
  creaseAlpha: 0.32,
  markAlpha: 0.22,
  borderAlpha: 0.3,
  /** Coloured side (front) and white side (back), as real kami. */
  frontColor: 0xc8423a,
  backColor: 0xf4f0e6,
  roughness: 0.85,
} as const;

/** A finished figure standing on the table. */
export const FINAL_POSE = {
  /** It looks to the left, turned this much towards the player. */
  yawDeg: 20,
  /** Layers close up to this share of PAPER.layerGap: open folds show the exaggerated gap as cracks. */
  layerGapScale: 0.25,
} as const;

export const TABLE = {
  /** Table top, centred under the paper. */
  width: 1.4,
  depth: 0.9,
  thickness: 0.035,
  color: 0xa06a3c,
  roughness: 0.62,
  /** Grain texture: canvas size in pixels and how many times it repeats across the top's width. */
  textureSize: 512,
  textureRepeat: 5,
} as const;

export const ROOM = {
  background: 0x2b2118,
  /** Image-based light from a small baked room, for the PBR materials. */
  environmentIntensity: 0.35,
  hemisphere: { sky: 0xfff4e2, ground: 0x4a3524, intensity: 0.5 },
  /** Soft window light from the upper left. */
  window: {
    color: 0xfff1dc,
    intensity: 2.4,
    position: { x: -0.6, y: 1.2, z: 0.45 },
    /** Half-size of the area the shadow map covers, around the paper. */
    shadowExtent: 0.3,
    /** Penumbra width for the soft shadow map. */
    shadowRadius: 4,
    /** A thin sheet both casts and receives its own shadow; without a bias it is striped with acne. */
    shadowBias: -0.0002,
    shadowNormalBias: 0.002,
  },
} as const;
