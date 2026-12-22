/**
 * Variable Layout Builder
 *
 * Builds a mapping from entities to flat array indices for analytical optimization.
 * Mirrors the logic of entity.addToValueMap() but tracks indices instead of Value objects.
 *
 * Locked/inferred coordinates get index -1 and their values are stored separately.
 * Free coordinates get sequential indices in the variable array.
 */

import type { ArucoMarker } from '../../entities/aruco-marker';
import type { Circle, CurveClick } from '../../entities/circle';
import type { WorldPoint } from '../../entities/world-point/WorldPoint';
import type { IOptimizableCamera } from '../IOptimizable';
import { fitMarkerPose, markerCornerOffsets, meanSide, solvedCornerPositions } from '../marker-pose';
import { cameraPoseOf } from '../camera-pose';
import { nearestAngle, referenceFor, solvedCircleShape } from '../circle-geometry';
import { circleCurvePoint, markerCornerPoint, type NormalSource } from './derived-points';
import type { CircleVariables, DerivedPoint, MarkerPoseVariables, VariableLayout } from './types';

/**
 * Options for adding a camera to the layout.
 */
export interface CameraLayoutOptions {
  optimizePose?: boolean;
  optimizeIntrinsics?: boolean;
  optimizeDistortion?: boolean;
  /** Hold the principal point of a camera with optimized intrinsics at the image center, even if the image may be cropped. */
  centerPrincipalPoint?: boolean;
}

/**
 * Builder for constructing VariableLayout from entities.
 */
export class VariableLayoutBuilder {
  private nextIndex = 0;
  private values: number[] = [];

  // Point indices: [x, y, z], -1 for locked
  // Use WorldPoint objects as keys (not names) to handle duplicate names
  private pointIndices = new Map<WorldPoint, [number, number, number]>();
  private pointLockedValues = new Map<WorldPoint, [number | null, number | null, number | null]>();

  private markers: MarkerPoseVariables[] = [];

  private circles = new Map<Circle, { radiusIndex: number; normalIndices: [number, number, number] | null }>();
  /** Starting angle and variable of every click on a circle */
  private clickAngles = new Map<CurveClick, number>();

  // Camera position indices: [x, y, z], -1 for locked
  private cameraPosIndices = new Map<string, [number, number, number]>();
  private cameraPosLockedValues = new Map<string, [number | null, number | null, number | null]>();

  // Camera quaternion indices: [w, x, y, z], -1 for locked
  private cameraQuatIndices = new Map<string, [number, number, number, number]>();
  private cameraQuatLockedValues = new Map<string, [number, number, number, number]>();

  // Camera intrinsics indices (focal length, principal point, etc.)
  private cameraIntrinsicsIndices = new Map<string, {
    focalLength: number;
    aspectRatio: number;
    principalPointX: number;
    principalPointY: number;
    skew: number;
    k1: number;
    k2: number;
    k3: number;
    p1: number;
    p2: number;
  }>();
  private cameraIntrinsicsValues = new Map<string, {
    focalLength: number;
    aspectRatio: number;
    principalPointX: number;
    principalPointY: number;
    skew: number;
    k1: number;
    k2: number;
    k3: number;
    p1: number;
    p2: number;
  }>();

  /**
   * Add a world point to the layout.
   * Matches WorldPoint.addToValueMap() logic.
   */
  addWorldPoint(point: WorldPoint): void {
    const lockedXyz = point.lockedXyz;
    const inferredXyz = point.inferredXyz;
    const optimizedXyz = point.optimizedXyz;

    const xLocked = point.isXLocked();
    const yLocked = point.isYLocked();
    const zLocked = point.isZLocked();

    // Effective values (locked/inferred take precedence)
    const xValue = lockedXyz[0] ?? inferredXyz[0];
    const yValue = lockedXyz[1] ?? inferredXyz[1];
    const zValue = lockedXyz[2] ?? inferredXyz[2];

    // Allocate indices for free variables
    const xIdx = xLocked ? -1 : this.allocate(optimizedXyz?.[0] ?? 0);
    const yIdx = yLocked ? -1 : this.allocate(optimizedXyz?.[1] ?? 0);
    const zIdx = zLocked ? -1 : this.allocate(optimizedXyz?.[2] ?? 0);

    // Use point object as key (not name or id) to handle duplicate names
    this.pointIndices.set(point, [xIdx, yIdx, zIdx]);
    this.pointLockedValues.set(point, [
      xLocked ? xValue : null,
      yLocked ? yValue : null,
      zLocked ? zValue : null,
    ]);
  }

  /** Add a world point that is held at its current position. */
  addFixedPoint(point: WorldPoint): void {
    this.pointIndices.set(point, [-1, -1, -1]);
    this.pointLockedValues.set(point, point.optimizedXyz ?? point.getEffectiveXyz());
  }

  /**
   * Add a marker that is solved for as a rigid body: 7 pose variables, starting from the pose that best fits
   * the corners' current positions. Markers of the same unknown size share one more variable, the log of their
   * edge length, which keeps it positive. The corner points must not be added themselves.
   */
  addMarker(marker: ArucoMarker): void {
    const corners = solvedCornerPositions(marker.corners);
    const { position, rotation } = corners
      ? fitMarkerPose(corners)
      : { position: [0, 0, 0], rotation: [1, 0, 0, 0] };
    const { fixedEdge, sameSizeMarkers } = marker;
    const edgeIndex = fixedEdge !== null
      ? -1
      : this.markers.find(entry => sameSizeMarkers.includes(entry.marker))?.edgeIndex
        ?? this.allocate(corners ? Math.log(meanSide(corners)) : 0);

    this.markers.push({
      marker,
      edgeIndex,
      getEdge: variables => fixedEdge ?? Math.exp(variables[edgeIndex]),
      positionIndices: [this.allocate(position[0]), this.allocate(position[1]), this.allocate(position[2])],
      rotationIndices: [
        this.allocate(rotation[0]),
        this.allocate(rotation[1]),
        this.allocate(rotation[2]),
        this.allocate(rotation[3]),
      ],
    });
  }

  /**
   * Add a circle with a position, normal and radius to start from. Its center, and the line its normal follows,
   * must be in the layout too. Clicks start at the angle where the circle appears closest to them.
   */
  addCircle(circle: Circle, clicks: Iterable<CurveClick>): void {
    const shape = solvedCircleShape(circle);
    if (!shape) throw new Error(`Circle "${circle.name}" has nothing to start from`);
    const sharing = [...this.circles].find(([other]) => other.radiusOwner === circle.radiusOwner);
    this.circles.set(circle, {
      radiusIndex: circle.radiusIsKnown ? -1 : sharing?.[1].radiusIndex ?? this.allocate(shape.radius),
      normalIndices: circle.normalAlong === null
        ? [this.allocate(shape.normal[0]), this.allocate(shape.normal[1]), this.allocate(shape.normal[2])]
        : null,
    });
    for (const click of clicks) {
      const nearest = nearestAngle(shape, cameraPoseOf(click.viewpoint), [click.u, click.v]);
      this.clickAngles.set(click, this.allocate(nearest?.angle ?? 0));
    }
  }

  /**
   * Add a camera to the layout.
   * Matches Viewpoint.addToValueMap() logic.
   */
  addCamera(camera: IOptimizableCamera, options: CameraLayoutOptions = {}): void {
    const {
      optimizePose = !camera.isPoseLocked,
      optimizeIntrinsics = false,
      centerPrincipalPoint = false,
    } = options;

    // Position
    const posIndices: [number, number, number] = optimizePose
      ? [
          this.allocate(camera.position[0]),
          this.allocate(camera.position[1]),
          this.allocate(camera.position[2]),
        ]
      : [-1, -1, -1];

    this.cameraPosIndices.set(camera.name, posIndices);
    this.cameraPosLockedValues.set(camera.name, optimizePose ? [null, null, null] : [...camera.position]);

    // Quaternion (rotation)
    const quatIndices: [number, number, number, number] = optimizePose
      ? [
          this.allocate(camera.rotation[0]),
          this.allocate(camera.rotation[1]),
          this.allocate(camera.rotation[2]),
          this.allocate(camera.rotation[3]),
        ]
      : [-1, -1, -1, -1];

    this.cameraQuatIndices.set(camera.name, quatIndices);
    this.cameraQuatLockedValues.set(camera.name, [...camera.rotation]);

    // Intrinsics (for reprojection provider)
    // Must match Viewpoint.addToValueMap() logic exactly

    // When useSimpleIntrinsics=true (default), only optimize f, cx, cy
    // aspectRatio and skew stay fixed at their current values (typically 1 and 0)
    const optimizeFullIntrinsics = optimizeIntrinsics && !camera.useSimpleIntrinsics;
    // Only optimize principal point if the image might be cropped
    // For uncropped images, PP should be locked to the image center
    const isCentered = !camera.isPossiblyCropped || (optimizeIntrinsics && centerPrincipalPoint);
    const optimizePrincipalPoint = optimizeIntrinsics && !isCentered;

    // Effective principal point values (same logic as autodiff)
    const effectivePPX = isCentered ? camera.imageWidth / 2 : camera.principalPointX;
    const effectivePPY = isCentered ? camera.imageHeight / 2 : camera.principalPointY;

    const intrinsicsIndices = {
      focalLength: optimizeIntrinsics ? this.allocate(camera.focalLength) : -1,
      // Principal point - only optimize if isPossiblyCropped
      principalPointX: optimizePrincipalPoint ? this.allocate(effectivePPX) : -1,
      principalPointY: optimizePrincipalPoint ? this.allocate(effectivePPY) : -1,
      // Full intrinsics - only if useSimpleIntrinsics=false
      aspectRatio: optimizeFullIntrinsics ? this.allocate(camera.aspectRatio) : -1,
      skew: optimizeFullIntrinsics ? this.allocate(0) : -1,  // skewCoefficient not in IOptimizableCamera
      // Distortion (not supported yet in analytical)
      k1: -1,
      k2: -1,
      k3: -1,
      p1: -1,
      p2: -1,
    };
    this.cameraIntrinsicsIndices.set(camera.name, intrinsicsIndices);

    // Extract distortion coefficients from arrays
    const [k1, k2, k3] = camera.radialDistortion;
    const [p1, p2] = camera.tangentialDistortion;

    const intrinsicsValues = {
      focalLength: camera.focalLength,
      aspectRatio: camera.aspectRatio,
      principalPointX: effectivePPX,
      principalPointY: effectivePPY,
      skew: 0, // Skew not in IOptimizableCamera, default to 0
      k1,
      k2,
      k3,
      p1,
      p2,
    };
    this.cameraIntrinsicsValues.set(camera.name, intrinsicsValues);
  }

  private allocate(initialValue: number): number {
    this.values.push(initialValue);
    return this.nextIndex++;
  }

  /**
   * Build the immutable VariableLayout.
   */
  build(): VariableLayout {
    const numVariables = this.nextIndex;
    const initialValues = new Float64Array(this.values);

    // Copy maps for closure
    const pointIndices = new Map(this.pointIndices);
    const pointLockedValues = new Map(this.pointLockedValues);
    const cameraPosIndices = new Map(this.cameraPosIndices);
    const cameraPosLockedValues = new Map(this.cameraPosLockedValues);
    const cameraQuatIndices = new Map(this.cameraQuatIndices);
    const cameraIntrinsicsIndices = new Map(this.cameraIntrinsicsIndices);
    const cameraIntrinsicsValues = new Map(this.cameraIntrinsicsValues);

    let nextPlaceholder = numVariables;
    const placeholders = (): [number, number, number] => {
      nextPlaceholder += 3;
      return [nextPlaceholder - 3, nextPlaceholder - 2, nextPlaceholder - 1];
    };
    const cornerPoints = new Map<WorldPoint, DerivedPoint>();
    for (const { marker, edgeIndex, getEdge, positionIndices, rotationIndices } of this.markers) {
      const position = { indices: positionIndices, get: createPointGetter(positionIndices, [null, null, null]) };
      const rotation = { indices: rotationIndices, get: createQuaternionGetter(rotationIndices, [1, 0, 0, 0]) };
      const edge = { index: edgeIndex, get: getEdge };
      markerCornerOffsets(1).forEach(([x, y, z], i) => {
        const corner = marker.corners[i];
        if (pointIndices.has(corner)) {
          throw new Error(`Corner "${corner.name}" of marker "${marker.name}" is already in the layout`);
        }
        const point = markerCornerPoint(placeholders(), { x, y, z }, edge, position, rotation);
        pointIndices.set(corner, [...point.indices]);
        cornerPoints.set(corner, point);
      });
    }

    const pointSource = (point: WorldPoint) => {
      const indices = pointIndices.get(point);
      if (!indices) throw new Error(`WorldPoint "${point.name}" not found in layout`);
      return {
        indices,
        get: cornerPoints.get(point)?.getPosition
          ?? createPointGetter(indices, pointLockedValues.get(point) ?? [null, null, null]),
      };
    };

    const curvePoints = new Map<CurveClick, DerivedPoint>();
    const circles = [...this.circles].map(([circle, { radiusIndex, normalIndices }]): CircleVariables => {
      const shape = solvedCircleShape(circle)!;
      const normal = normalSource(circle, normalIndices, pointSource);
      const radius = {
        index: radiusIndex,
        get: (variables: Float64Array) => radiusIndex >= 0 ? variables[radiusIndex] : shape.radius,
      };
      for (const click of circle.clicks) {
        const angleIndex = this.clickAngles.get(click);
        if (angleIndex === undefined) continue;
        curvePoints.set(click, circleCurvePoint(
          placeholders(), pointSource(circle.center), normal, referenceFor(shape.normal), radius, angleIndex));
      }
      return { circle, normalIndices, getNormal: normal.get, getRadius: radius.get };
    });

    return {
      numVariables,
      initialValues,
      markerPoses: [...this.markers],
      circles,
      derivedPoints: [...cornerPoints.values(), ...curvePoints.values()],

      getCurvePoint(click: CurveClick): DerivedPoint {
        const point = curvePoints.get(click);
        if (!point) throw new Error(`Click on "${click.curve.name}" not found in layout`);
        return point;
      },

      getWorldPointGetter: (point: WorldPoint) => pointSource(point).get,

      getWorldPointIndices: (point: WorldPoint) => pointSource(point).indices,

      getCameraPosIndices(cameraId: string): readonly [number, number, number] {
        const indices = cameraPosIndices.get(cameraId);
        if (!indices) {
          throw new Error(`Camera "${cameraId}" not found in layout`);
        }
        return indices;
      },

      getCameraQuatIndices(cameraId: string): readonly [number, number, number, number] {
        const indices = cameraQuatIndices.get(cameraId);
        if (!indices) {
          throw new Error(`Camera "${cameraId}" not found in layout`);
        }
        return indices;
      },

      getLockedWorldPointValue(point: WorldPoint, axis: 'x' | 'y' | 'z'): number | undefined {
        const locked = pointLockedValues.get(point);
        if (!locked) return undefined;
        const idx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
        return locked[idx] ?? undefined;
      },

      getLockedCameraPosValue(cameraId: string, axis: 'x' | 'y' | 'z'): number | undefined {
        const locked = cameraPosLockedValues.get(cameraId);
        if (!locked) return undefined;
        const idx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
        return locked[idx] ?? undefined;
      },

      getCameraIntrinsicsIndices(cameraId: string) {
        return cameraIntrinsicsIndices.get(cameraId);
      },

      getCameraIntrinsicsValues(cameraId: string) {
        return cameraIntrinsicsValues.get(cameraId);
      },
    };
  }

  /**
   * Get intrinsics values for a camera (used by reprojection provider).
   */
  getCameraIntrinsics(cameraId: string): {
    focalLength: number;
    aspectRatio: number;
    principalPointX: number;
    principalPointY: number;
    skew: number;
    k1: number;
    k2: number;
    k3: number;
    p1: number;
    p2: number;
  } | undefined {
    return this.cameraIntrinsicsValues.get(cameraId);
  }

  /**
   * Get the current variable count.
   */
  get variableCount(): number {
    return this.nextIndex;
  }
}

/** Where the normal of a circle comes from: its own variables, the two ends of a line, or a world axis. */
function normalSource(
  circle: Circle,
  normalIndices: [number, number, number] | null,
  pointSource: (point: WorldPoint) => { indices: [number, number, number]; get: ReturnType<typeof createPointGetter> }
): NormalSource {
  if (normalIndices) {
    return {
      variableIndices: normalIndices,
      get: createPointGetter(normalIndices, [null, null, null]),
      pullBack: dn => [dn.x, dn.y, dn.z],
    };
  }
  const along = circle.normalAlong;
  if (along !== null && typeof along !== 'string') {
    const a = pointSource(along.pointA);
    const b = pointSource(along.pointB);
    return {
      variableIndices: [...a.indices, ...b.indices],
      get: variables => {
        const from = a.get(variables);
        const to = b.get(variables);
        return { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
      },
      pullBack: dn => [-dn.x, -dn.y, -dn.z, dn.x, dn.y, dn.z],
    };
  }
  const axis = { x: along === 'x' ? 1 : 0, y: along === 'y' ? 1 : 0, z: along === 'z' ? 1 : 0 };
  return { variableIndices: [], get: () => axis, pullBack: () => [] };
}

/**
 * Helper to create a point getter function for providers.
 * Returns a function that extracts a 3D point from the variables array,
 * using locked values where appropriate.
 */
export function createPointGetter(
  indices: readonly [number, number, number],
  lockedValues: readonly [number | null, number | null, number | null]
): (variables: Float64Array) => { x: number; y: number; z: number } {
  const [xIdx, yIdx, zIdx] = indices;
  const [xLocked, yLocked, zLocked] = lockedValues;

  return (variables: Float64Array) => ({
    x: xIdx >= 0 ? variables[xIdx] : xLocked!,
    y: yIdx >= 0 ? variables[yIdx] : yLocked!,
    z: zIdx >= 0 ? variables[zIdx] : zLocked!,
  });
}

/**
 * Helper to create a quaternion getter function for providers.
 */
export function createQuaternionGetter(
  indices: readonly [number, number, number, number],
  lockedValues: readonly [number, number, number, number]
): (variables: Float64Array) => { w: number; x: number; y: number; z: number } {
  const [wIdx, xIdx, yIdx, zIdx] = indices;
  const [wLocked, xLocked, yLocked, zLocked] = lockedValues;

  return (variables: Float64Array) => ({
    w: wIdx >= 0 ? variables[wIdx] : wLocked,
    x: xIdx >= 0 ? variables[xIdx] : xLocked,
    y: yIdx >= 0 ? variables[yIdx] : yLocked,
    z: zIdx >= 0 ? variables[zIdx] : zLocked,
  });
}
