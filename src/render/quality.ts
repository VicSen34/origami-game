import { QUALITY_PRESETS, type QualityId, type QualityPreset } from '../data/quality';

/** Phones and tablets report a coarse primary pointer; headless runs have no matchMedia and count as desktop. */
export function detectQuality(): QualityId {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return coarse ? 'mobile' : 'desktop';
}

export function qualityPreset(id: QualityId = detectQuality()): QualityPreset {
  return QUALITY_PRESETS[id];
}
