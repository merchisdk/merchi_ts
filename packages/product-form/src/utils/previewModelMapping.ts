import { fitAngularU, type PositionAttribute, type UvAttribute } from './bodyCylinderUv';

export interface BandFillMapping {
  /** Mirror the inside band fill horizontally. Lettering is never mirrored. */
  insideMirror: boolean;
  /** Turn the inside band fill 180 degrees. Used by the closed wristband unwrap. */
  insideTranspose: boolean;
  /** Mirror the Body rim. Off when Body UVs already follow the outside template. */
  bodyMirror: boolean;
}

/**
 * Closed bands whose print UVs wrap around the model keep the wristband fill.
 * Any other model is painted from its authored UVs. The inside fill is still
 * mirrored so a face unwrapped for reading lines up with the outside color.
 */
export function bandFillMapping(cylindrical: boolean): BandFillMapping {
  if (cylindrical) {
    return { insideMirror: true, insideTranspose: true, bodyMirror: true };
  }
  return { insideMirror: true, insideTranspose: false, bodyMirror: false };
}

/** True when print u follows the angle around Y, as on the closed wristband. */
export function printUvsAreCylindrical(
  positions: PositionAttribute,
  uv: UvAttribute,
): boolean {
  return fitAngularU(positions, uv) != null;
}
