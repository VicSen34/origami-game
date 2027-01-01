/**
 * Render quality presets (architecture §1, §4.4). Phones and tablets get the
 * mobile preset; the user will be able to override it in Ajustes.
 */
export interface QualityPreset {
  /** Device pixel ratio is clamped to this. */
  maxPixelRatio: number;
  /** MSAA on the default framebuffer. */
  antialias: boolean;
  shadowMapSize: number;
}

export const QUALITY_PRESETS = {
  desktop: { maxPixelRatio: 3, antialias: true, shadowMapSize: 2048 },
  mobile: { maxPixelRatio: 2, antialias: true, shadowMapSize: 1024 },
} as const satisfies Record<string, QualityPreset>;

export type QualityId = keyof typeof QUALITY_PRESETS;
