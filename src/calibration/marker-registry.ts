import type { WorldUnit } from '../entities/project'
import { round6 } from '../utils/round6'

/** World units per meter */
export const UNIT_SCALE: Record<WorldUnit, number> = {
  m: 1,
  cm: 100,
  mm: 1000,
  in: 1 / 0.0254,
  ft: 1 / 0.3048,
}

/** A calibration sheet Rotera prints */
export interface MarkerDefinition {
  id: number
  /** The edge the sheet has when it is printed at 100% */
  edgeSizeMeters: number
  label: string
}

export const MARKER_DEFINITIONS: MarkerDefinition[] = [
  { id: 0, edgeSizeMeters: 0.03, label: '3 cm' },
  { id: 1, edgeSizeMeters: 0.05, label: '5 cm' },
  { id: 2, edgeSizeMeters: 0.10, label: '10 cm' },
  { id: 3, edgeSizeMeters: 0.20, label: '20 cm' },
]

export const KNOWN_MARKER_IDS = new Set(MARKER_DEFINITIONS.map(m => m.id))

export function getMarkerDefinition(id: number): MarkerDefinition | undefined {
  return MARKER_DEFINITIONS.find(m => m.id === id)
}

/**
 * Gap between marker BR corner and the axis origin, in meters.
 * Rounded up from the ArUco quiet zone (s/7) to the nearest 1cm for clean coordinates.
 * E.g. 3cm marker: s/7 = 4.3mm → gap = 1cm. R ends up at (-1,0,-1) in cm.
 */
export function getMarkerGapMeters(def: MarkerDefinition): number {
  return Math.ceil(def.edgeSizeMeters / 7 * 100) / 100
}

/** The edge length, in `unit`, that the printed number suggests; null for a marker that is not from a Rotera sheet. */
export function getSuggestedMarkerSize(id: number, unit: WorldUnit): number | null {
  const definition = getMarkerDefinition(id)
  return definition ? round6(definition.edgeSizeMeters * UNIT_SCALE[unit]) : null
}

/** The gap of the Rotera sheet with this number, in `unit`; 0 for other markers, which have no printed axes. */
export function getMarkerGap(id: number, unit: WorldUnit): number {
  const definition = getMarkerDefinition(id)
  return definition ? round6(getMarkerGapMeters(definition) * UNIT_SCALE[unit]) : 0
}

/** The same gap when the edge of the printed square is the unit of length, for a print of unknown size. */
export function getRelativeMarkerGap(id: number): number {
  const definition = getMarkerDefinition(id)
  return definition ? round6(getMarkerGapMeters(definition) / definition.edgeSizeMeters) : 0
}

/**
 * World coordinates for the 4 ArUco corners.
 * Origin (0,0,0) is at the axis intersection on the calibration sheet.
 * BR corner = reference point R, offset by the gap.
 * A marker without a gap has its BR corner at the origin.
 * ArUco corners are ordered: TL, TR, BR, BL (clockwise from top-left).
 *
 * Floor mode (Y=0 plane):
 *   TL ----------- TR
 *    |               |
 *   BL ----------- BR/R --- gap --- O (0,0,0)
 *                             |
 *                            gap
 */
export function getMarkerCornerPositions(
  size: number,
  gap: number,
  placement: 'floor' | 'wall'
): [[number, number, number], [number, number, number], [number, number, number], [number, number, number]] {
  const s = size
  const g = gap
  if (placement === 'floor') {
    return [
      [-s - g, 0, -s - g], // TL
      [-g, 0, -s - g],     // TR
      [-g, 0, -g],         // BR = reference point R
      [-s - g, 0, -g],     // BL
    ]
  }
  // Wall mode: marker on vertical XY plane
  // Origin at axis intersection, marker extends left (-X) and up (+Y)
  return [
    [-s - g, s + g, 0], // TL
    [-g, s + g, 0],     // TR
    [-g, g, 0],         // BR = reference point R
    [-s - g, g, 0],     // BL
  ]
}
