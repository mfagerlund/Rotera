/**
 * Pose of an ArUco marker as a rigid square: fitting it to corner positions,
 * finding it from the images, and scaling the scene by it. A rectangle of known size
 * is found from the images in the same way.
 *
 * Marker frame: origin at the centre, x from TL to TR, y from BL to TL, z out of the printed side.
 */

import { PROVISIONAL_EDGE, type ArucoMarker, type MarkerCornerPoints } from '../entities/aruco-marker';
import type { Viewpoint } from '../entities/viewpoint';
import type { WorldPoint } from '../entities/world-point';
import { add, cross, distance, dot, magnitude, normalize, scale, subtract } from '../utils/vec3';
import { quaternionInverse, quaternionRotateVector } from '../utils/quaternion';
import { pixelToCameraRay, projectPointToPixel } from './analytical/project-point-plain';
import { viewpointIntrinsics } from '../utils/projection';
import { scaleScene } from './initialization-phases';
import { matrixToQuaternion } from './math-utils-common';
import type { KnownRectangle } from './known-rectangles';
import { log } from './optimization-logger';

type Vec3 = [number, number, number];
type CornerPositions = readonly [Vec3, Vec3, Vec3, Vec3];
/** What has a known shape and four corners to find in the images */
export type Sheet = ArucoMarker | KnownRectangle;

export interface MarkerPose {
  /** World position of the marker centre */
  position: Vec3;
  /** Quaternion [w, x, y, z] from the marker frame to the world */
  rotation: [number, number, number, number];
}

/** Corner positions in the marker frame, in the order of ArucoMarker.corners. */
export function markerCornerOffsets(width: number, height: number = width): CornerPositions {
  const w = width / 2;
  const h = height / 2;
  return [[-w, h, 0], [w, h, 0], [w, -h, 0], [-w, -h, 0]];
}

export function markerCornerPositions(pose: MarkerPose, width: number, height: number = width): CornerPositions {
  const place = (offset: Vec3): Vec3 => add(pose.position, quaternionRotateVector(pose.rotation, offset));
  const [tl, tr, br, bl] = markerCornerOffsets(width, height);
  return [place(tl), place(tr), place(br), place(bl)];
}

export function meanSide(corners: CornerPositions): number {
  return corners.reduce((sum, corner, i) => sum + distance(corner, corners[(i + 1) % 4]), 0) / 4;
}

/** The pose whose square, or rectangle, lies closest to four corners, which need not be exactly square to each other or of the right size. */
export function fitMarkerPose([tl, tr, br, bl]: CornerPositions): MarkerPose {
  const position = scale(add(add(tl, tr), add(br, bl)), 0.25);
  const right = normalize(subtract(add(tr, br), add(tl, bl)));
  const up = normalize(subtract(add(tl, tr), add(bl, br)));
  // Square up the two edge directions symmetrically: their sum and difference are always perpendicular
  const sum = normalize(add(right, up));
  const difference = normalize(subtract(right, up));
  const x = scale(add(sum, difference), Math.SQRT1_2);
  const y = scale(subtract(sum, difference), Math.SQRT1_2);
  const z = cross(x, y);
  if (magnitude(z) < 0.5) return { position, rotation: [1, 0, 0, 0] };
  return { position, rotation: matrixToQuaternion([0, 1, 2].map(row => [x[row], y[row], z[row]])) };
}

/** Current solved positions of the corners, or null while any is missing. */
export function solvedCornerPositions(corners: MarkerCornerPoints): CornerPositions | null {
  const [tl, tr, br, bl] = corners.map(corner => corner.optimizedXyz);
  return tl && tr && br && bl ? [tl, tr, br, bl] : null;
}

/**
 * World positions of the corners from one photo: a rectangle's corners satisfy TL + BR = TR + BL,
 * which fixes the depths along the four rays up to scale, and the mean edge length fixes the scale.
 */
function cornersFromView(sheet: Sheet, edge: number, viewpoint: Viewpoint): CornerPositions | null {
  const intrinsics = viewpointIntrinsics(viewpoint);
  const rays: Vec3[] = [];
  for (const corner of sheet.corners) {
    const [imagePoint] = viewpoint.getImagePointsForWorldPoint(corner);
    if (!imagePoint) return null;
    rays.push(pixelToCameraRay(imagePoint.u, imagePoint.v, intrinsics));
  }
  const [tl, tr, br, bl] = rays;

  // Cramer's rule for dTL*tl - dTR*tr + dBR*br = bl, the depth of BL being 1
  const determinant = dot(tl, cross(tr, br));
  if (Math.abs(determinant) < 1e-12) return null;
  const depths = [
    dot(bl, cross(tr, br)) / determinant,
    -dot(tl, cross(bl, br)) / determinant,
    dot(tl, cross(tr, bl)) / determinant,
    1,
  ];
  if (depths.some(depth => !(depth > 0))) return null;

  const [inTl, inTr, inBr, inBl] = rays.map((ray, i) => scale(ray, depths[i]));
  const factor = edge / meanSide([inTl, inTr, inBr, inBl]);
  const toWorld = quaternionInverse(viewpoint.rotation);
  const place = (corner: Vec3): Vec3 =>
    add(viewpoint.position, quaternionRotateVector(toWorld, scale(corner, factor)));
  return [place(inTl), place(inTr), place(inBr), place(inBl)];
}

/** Squared pixels a sheet's four corners must gain together before its solved tilt is given up. */
const MIN_TILT_GAIN = 4;

/** The other tilt that looks nearly the same to a camera: the sheet mirrored in the plane facing that camera. */
function flipTowards([tl, tr, br, bl]: CornerPositions, cameraPosition: Vec3): CornerPositions {
  const centre = scale(add(add(tl, tr), add(br, bl)), 0.25);
  const view = normalize(subtract(cameraPosition, centre));
  const flip = (corner: Vec3): Vec3 => subtract(corner, scale(view, 2 * dot(view, subtract(corner, centre))));
  return [flip(tl), flip(tr), flip(br), flip(bl)];
}

function squaredReprojectionError(sheet: Sheet, positions: CornerPositions, viewpoints: readonly Viewpoint[]): number {
  let total = 0;
  for (const viewpoint of viewpoints) {
    const intrinsics = viewpointIntrinsics(viewpoint);
    sheet.corners.forEach((corner, i) => {
      for (const imagePoint of viewpoint.getImagePointsForWorldPoint(corner)) {
        const pixel = projectPointToPixel(positions[i], viewpoint.position, viewpoint.rotation, intrinsics);
        total += pixel ? (pixel[0] - imagePoint.u) ** 2 + (pixel[1] - imagePoint.v) ** 2 : Infinity;
      }
    });
  }
  return total;
}

/**
 * The rigid square or rectangle that best explains the given photos: the present corners, or either tilt each photo allows.
 * A marker of unknown size keeps the edge its present corners have.
 */
function findCorners(sheet: Sheet, viewpoints: readonly Viewpoint[]): { positions: CornerPositions; error: number } | null {
  const candidates: CornerPositions[] = [];
  const present = solvedCornerPositions(sheet.corners);
  const square = (edge: number) => ({ width: edge, height: edge });
  const { width, height } = 'width' in sheet ? sheet : square(sheet.size ?? (present ? meanSide(present) : PROVISIONAL_EDGE));
  if (present) candidates.push(present);
  for (const viewpoint of viewpoints) {
    const corners = cornersFromView(sheet, (width + height) / 2, viewpoint);
    if (corners) candidates.push(corners, flipTowards(corners, viewpoint.position));
  }

  let best: { positions: CornerPositions; error: number } | null = null;
  for (const candidate of candidates) {
    const positions = markerCornerPositions(fitMarkerPose(candidate), width, height);
    const error = squaredReprojectionError(sheet, positions, viewpoints);
    if (!best || error < best.error) best = { positions, error };
  }
  return best;
}

function placeCorners(sheet: Sheet, positions: CornerPositions): void {
  sheet.corners.forEach((corner, i) => { corner.optimizedXyz = [...positions[i]]; });
}

/**
 * Put the corners of every given marker and rectangle on the rigid shape that best explains the already placed
 * photos, so the solver starts from the right one of the two tilts each photo allows.
 */
export function seedSheetPoses(sheets: Iterable<Sheet>, placedViewpoints: ReadonlySet<Viewpoint>): void {
  for (const sheet of sheets) {
    const viewpoints = sheet.viewpoints.filter(viewpoint => placedViewpoints.has(viewpoint));
    const best = findCorners(sheet, viewpoints);
    if (!best) continue;
    placeCorners(sheet, best.positions);
    log(`[Sheet] ${sheet.name}: seeded from ${viewpoints.length} photos, squared error ${best.error.toFixed(1)}`);
  }
}

/**
 * Turn over the solved markers and rectangles that fit their photos far better with the other tilt. A start with a
 * rough focal length can pick the wrong one, and the solver cannot cross from one to the other.
 *
 * @returns Whether any was moved, so the scene needs solving again
 */
export function correctSheetTilts(sheets: Iterable<Sheet>, placedViewpoints: ReadonlySet<Viewpoint>): boolean {
  let moved = false;
  for (const sheet of sheets) {
    const present = solvedCornerPositions(sheet.corners);
    const viewpoints = sheet.viewpoints.filter(viewpoint => placedViewpoints.has(viewpoint));
    const best = findCorners(sheet, viewpoints);
    if (!present || !best) continue;
    const error = squaredReprojectionError(sheet, present, viewpoints);
    if (error - best.error < MIN_TILT_GAIN || best.error > error / 2) continue;
    placeCorners(sheet, best.positions);
    log(`[Sheet] ${sheet.name}: other tilt, squared error ${error.toFixed(1)} to ${best.error.toFixed(1)}`);
    moved = true;
  }
  return moved;
}

/**
 * Scale the scene so that the markers triangulated from two or more placed photos get their measured size.
 *
 * @returns The scale factor applied, or 1 if no marker of known size is triangulated
 */
export function applyScaleFromMarkers(
  markers: Iterable<ArucoMarker>,
  points: WorldPoint[],
  viewpoints: Viewpoint[],
  placedViewpoints: ReadonlySet<Viewpoint>
): number {
  const ratios: number[] = [];
  for (const marker of markers) {
    if (marker.size === null) continue;
    const corners = solvedCornerPositions(marker.corners);
    const photos = marker.viewpoints.filter(viewpoint => placedViewpoints.has(viewpoint)).length;
    if (!corners || photos < 2) continue;
    const side = meanSide(corners);
    if (side > 1e-6) ratios.push(marker.size / side);
  }
  if (ratios.length === 0) return 1;

  const factor = ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
  log(`[Scale] Markers: scale=${factor.toFixed(3)} from ${ratios.length} markers`);
  scaleScene(factor, points, viewpoints);
  return factor;
}
