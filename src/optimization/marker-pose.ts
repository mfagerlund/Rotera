/**
 * Pose of an ArUco marker as a rigid square: fitting it to corner positions,
 * finding it from the images, and scaling the scene by it.
 *
 * Marker frame: origin at the centre, x from TL to TR, y from BL to TL, z out of the printed side.
 */

import type { ArucoMarker, MarkerCornerPoints } from '../entities/aruco-marker';
import type { Viewpoint } from '../entities/viewpoint';
import type { WorldPoint } from '../entities/world-point';
import { add, cross, distance, dot, magnitude, normalize, scale, subtract } from '../utils/vec3';
import { quaternionInverse, quaternionRotateVector } from '../utils/quaternion';
import { pixelToCameraRay, projectPointToPixel } from './analytical/project-point-plain';
import type { PlainCameraIntrinsics } from './analytical/project-point-plain';
import { scaleScene } from './initialization-phases';
import { matrixToQuaternion } from './math-utils-common';
import { log } from './optimization-logger';

type Vec3 = [number, number, number];
type CornerPositions = readonly [Vec3, Vec3, Vec3, Vec3];

export interface MarkerPose {
  /** World position of the marker centre */
  position: Vec3;
  /** Quaternion [w, x, y, z] from the marker frame to the world */
  rotation: [number, number, number, number];
}

/** Corner positions in the marker frame, in the order of ArucoMarker.corners. */
export function markerCornerOffsets(size: number): CornerPositions {
  const h = size / 2;
  return [[-h, h, 0], [h, h, 0], [h, -h, 0], [-h, -h, 0]];
}

export function markerCornerPositions(pose: MarkerPose, size: number): CornerPositions {
  const place = (offset: Vec3): Vec3 => add(pose.position, quaternionRotateVector(pose.rotation, offset));
  const [tl, tr, br, bl] = markerCornerOffsets(size);
  return [place(tl), place(tr), place(br), place(bl)];
}

export function meanSide(corners: CornerPositions): number {
  return corners.reduce((sum, corner, i) => sum + distance(corner, corners[(i + 1) % 4]), 0) / 4;
}

/** The pose whose square lies closest to four corners, which need not be exactly square or of the right size. */
export function fitMarkerPose([tl, tr, br, bl]: CornerPositions): MarkerPose {
  const position = centreOf([tl, tr, br, bl]);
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

function viewpointIntrinsics(viewpoint: Viewpoint): PlainCameraIntrinsics {
  const [k1, k2, k3] = viewpoint.radialDistortion;
  const [p1, p2] = viewpoint.tangentialDistortion;
  return {
    fx: viewpoint.focalLength,
    fy: viewpoint.focalLength * viewpoint.aspectRatio,
    cx: viewpoint.principalPointX,
    cy: viewpoint.principalPointY,
    k1, k2, k3, p1, p2,
  };
}

/**
 * World positions of the corners from one photo: a square's corners satisfy TL + BR = TR + BL,
 * which fixes the depths along the four rays up to scale, and the edge length fixes the scale.
 */
function cornersFromView(marker: ArucoMarker, viewpoint: Viewpoint, edge: number): CornerPositions | null {
  const intrinsics = viewpointIntrinsics(viewpoint);
  const rays: Vec3[] = [];
  for (const corner of marker.corners) {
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

  const inCamera = rays.map((ray, i) => scale(ray, depths[i]));
  const factor = edge / meanSide([inCamera[0], inCamera[1], inCamera[2], inCamera[3]]);
  const toWorld = quaternionInverse(viewpoint.rotation);
  const place = (corner: Vec3): Vec3 =>
    add(viewpoint.position, quaternionRotateVector(toWorld, scale(corner, factor)));
  return [place(inCamera[0]), place(inCamera[1]), place(inCamera[2]), place(inCamera[3])];
}

/** The other tilt that looks nearly the same to a camera: the square mirrored in the plane facing that camera. */
function flipTowards([tl, tr, br, bl]: CornerPositions, cameraPosition: Vec3): CornerPositions {
  const centre = centreOf([tl, tr, br, bl]);
  const view = normalize(subtract(cameraPosition, centre));
  const flip = (corner: Vec3): Vec3 => subtract(corner, scale(view, 2 * dot(view, subtract(corner, centre))));
  return [flip(tl), flip(tr), flip(br), flip(bl)];
}

function squaredReprojectionError(marker: ArucoMarker, positions: CornerPositions, viewpoints: readonly Viewpoint[]): number {
  let total = 0;
  for (const viewpoint of viewpoints) {
    const intrinsics = viewpointIntrinsics(viewpoint);
    marker.corners.forEach((corner, i) => {
      for (const imagePoint of viewpoint.getImagePointsForWorldPoint(corner)) {
        const pixel = projectPointToPixel(positions[i], viewpoint.position, viewpoint.rotation, intrinsics);
        total += pixel ? (pixel[0] - imagePoint.u) ** 2 + (pixel[1] - imagePoint.v) ** 2 : Infinity;
      }
    });
  }
  return total;
}

function centreOf([tl, tr, br, bl]: CornerPositions): Vec3 {
  return scale(add(add(tl, tr), add(br, bl)), 0.25);
}

/**
 * The unknown edge length of markers printed at one size, from the placed photos. The centre of a marker lies at
 * `camera + edge * offset` with an offset each photo gives, so the edge is where the photos agree best.
 * Null when no marker is seen in two photos from different places.
 */
function edgeFromViews(markers: readonly ArucoMarker[], placedViewpoints: ReadonlySet<Viewpoint>): number | null {
  let numerator = 0;
  let denominator = 0;
  for (const marker of markers) {
    const views = marker.viewpoints.filter(viewpoint => placedViewpoints.has(viewpoint)).flatMap(viewpoint => {
      const corners = cornersFromView(marker, viewpoint, 1);
      return corners ? [{ position: viewpoint.position, offset: subtract(centreOf(corners), viewpoint.position) }] : [];
    });
    views.forEach((a, i) => views.slice(i + 1).forEach(b => {
      const difference = subtract(b.offset, a.offset);
      numerator += dot(subtract(a.position, b.position), difference);
      denominator += dot(difference, difference);
    }));
  }
  const edge = numerator / denominator;
  return edge > 1e-9 && Number.isFinite(edge) ? edge : null;
}

/** The edge length to start from: the fixed one, or the best guess for a size the solver has to estimate. */
function startingEdge(marker: ArucoMarker, placedViewpoints: ReadonlySet<Viewpoint>): number {
  if (marker.fixedEdge !== null) return marker.fixedEdge;
  const sameSize = [marker, ...marker.sameSizeMarkers];
  const estimate = edgeFromViews(sameSize, placedViewpoints);
  if (estimate !== null) return estimate;
  const solved = sameSize.flatMap(other => {
    const corners = solvedCornerPositions(other.corners);
    return corners ? [meanSide(corners)] : [];
  });
  return solved.find(edge => edge > 0) ?? 1;
}

/**
 * Put the corners of every marker that is not the world anchor on the rigid square that best explains the
 * given (already placed) photos, so the solver starts from the right one of the two tilts each photo allows.
 */
export function seedMarkerPoses(markers: Iterable<ArucoMarker>, placedViewpoints: ReadonlySet<Viewpoint>): void {
  // The edges first: seeding moves the corners that a guess may be based on
  const free = Array.from(markers).filter(marker => !marker.isAnchored)
    .map(marker => ({ marker, edge: startingEdge(marker, placedViewpoints) }));
  for (const { marker, edge } of free) {
    const viewpoints = marker.viewpoints.filter(viewpoint => placedViewpoints.has(viewpoint));
    const candidates: CornerPositions[] = [];
    const triangulated = solvedCornerPositions(marker.corners);
    if (triangulated) candidates.push(triangulated);
    for (const viewpoint of viewpoints) {
      const corners = cornersFromView(marker, viewpoint, edge);
      if (corners) candidates.push(corners, flipTowards(corners, viewpoint.position));
    }

    let best: { positions: CornerPositions; error: number } | null = null;
    for (const candidate of candidates) {
      const positions = markerCornerPositions(fitMarkerPose(candidate), edge);
      const error = squaredReprojectionError(marker, positions, viewpoints);
      if (!best || error < best.error) best = { positions, error };
    }
    if (!best) continue;

    const { positions, error } = best;
    marker.corners.forEach((corner, i) => { corner.optimizedXyz = [...positions[i]]; });
    log(`[Marker] ${marker.name}: seeded from ${viewpoints.length} photos, squared error ${error.toFixed(1)}`);
  }
}

/**
 * Scale the scene so that the markers of known size triangulated from two or more placed photos get that size.
 *
 * @returns The scale factor applied, or 1 if no marker is triangulated
 */
export function applyScaleFromMarkers(
  markers: Iterable<ArucoMarker>,
  points: WorldPoint[],
  viewpoints: Viewpoint[],
  placedViewpoints: ReadonlySet<Viewpoint>
): number {
  const ratios: number[] = [];
  for (const marker of markers) {
    const corners = solvedCornerPositions(marker.corners);
    const photos = marker.viewpoints.filter(viewpoint => placedViewpoints.has(viewpoint)).length;
    if (!corners || photos < 2 || marker.fixedEdge === null) continue;
    const side = meanSide(corners);
    if (side > 1e-6) ratios.push(marker.fixedEdge / side);
  }
  if (ratios.length === 0) return 1;

  const factor = ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length;
  log(`[Scale] Markers: scale=${factor.toFixed(3)} from ${ratios.length} markers`);
  scaleScene(factor, points, viewpoints);
  return factor;
}
