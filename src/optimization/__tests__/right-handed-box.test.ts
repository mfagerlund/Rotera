/**
 * A synthetic right-handed box (+Y up) seen by two cameras with exact image points and
 * vanishing lines. Whatever subset of axes is locked, the solve must come back right-handed:
 * +Y up, every signed lock held, the true focal length, and sub-half-pixel reprojection.
 */
import { describe, it, expect } from '@jest/globals';
import { Project } from '../../entities/project';
import { WorldPoint } from '../../entities/world-point';
import { Viewpoint } from '../../entities/viewpoint';
import { ImagePoint } from '../../entities/imagePoint';
import { VanishingLine, type VanishingLineAxis } from '../../entities/vanishing-line';
import { optimizeProject, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project';
import { projectPointToPixel, pixelToCameraRay, type PlainCameraIntrinsics } from '../analytical/project-point-plain';
import { matrixToQuaternion } from '../math-utils-common';
import { quatRotate } from '../analytical/quat-rotate';

type Vec3 = [number, number, number];
type Quat = [number, number, number, number];

const WIDTH = 1920;
const HEIGHT = 1080;
const FOCAL = 1500;
const INTRINSICS: PlainCameraIntrinsics = {
  fx: FOCAL, fy: FOCAL, cx: WIDTH / 2, cy: HEIGHT / 2, k1: 0, k2: 0, k3: 0, p1: 0, p2: 0,
};

const S = 10;
const CORNERS: Record<string, Vec3> = {
  O: [0, 0, 0], X: [S, 0, 0], Y: [0, S, 0], Z: [0, 0, S],
  XY: [S, S, 0], XZ: [S, 0, S], YZ: [0, S, S], XYZ: [S, S, S],
};

// Two box edges per axis, each drawn as a vanishing line in every image.
const VANISHING_EDGES: [VanishingLineAxis, string, string][] = [
  ['x', 'O', 'X'], ['x', 'Y', 'XY'],
  ['y', 'O', 'Y'], ['y', 'X', 'XY'],
  ['z', 'O', 'Z'], ['z', 'X', 'XZ'],
];

const CAMERAS: { name: string; position: Vec3 }[] = [
  { name: 'Left', position: [28, 17, -22] },
  { name: 'Right', position: [-16, 21, -24] },
];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
];
const normalize = (a: Vec3): Vec3 => {
  const n = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / n, a[1] / n, a[2] / n];
};

/** World-to-camera rotation of an OpenCV camera (+X right, +Y down, +Z forward) looking at the box centre, +Y up. */
function lookAtBox(position: Vec3): Quat {
  const forward = normalize(sub([S / 2, S / 2, S / 2], position));
  const right = normalize(cross(forward, [0, 1, 0]));
  const down = cross(forward, right);
  return matrixToQuaternion([right, down, forward]);
}

function pixel(world: Vec3, position: Vec3, rotation: Quat): [number, number] {
  const p = projectPointToPixel(world, position, rotation, INTRINSICS);
  if (!p) throw new Error('synthetic point behind camera');
  return p;
}

function buildBox(locked: Record<string, Vec3>, cameraOrder: string[]): { project: Project; points: Map<string, WorldPoint> } {
  const project = Project.create('Right-handed box');
  const points = new Map<string, WorldPoint>();
  for (const name of Object.keys(CORNERS)) {
    const lock = locked[name];
    const wp = WorldPoint.create(name, { lockedXyz: lock ? [...lock] : [null, null, null] });
    points.set(name, wp);
    project.addWorldPoint(wp);
  }

  for (const cameraName of cameraOrder) {
    const { position } = CAMERAS.find(c => c.name === cameraName)!;
    const rotation = lookAtBox(position);
    const viewpoint = Viewpoint.create(cameraName, `${cameraName}.jpg`, '', WIDTH, HEIGHT, { isPossiblyCropped: false });
    project.addViewpoint(viewpoint);

    for (const [name, xyz] of Object.entries(CORNERS)) {
      const [u, v] = pixel(xyz, position, rotation);
      const wp = points.get(name)!;
      const ip = ImagePoint.create(wp, viewpoint, u, v);
      project.addImagePoint(ip);
      viewpoint.addImagePoint(ip);
      wp.addImagePoint(ip);
    }

    for (const [axis, a, b] of VANISHING_EDGES) {
      const [ua, va] = pixel(CORNERS[a], position, rotation);
      const [ub, vb] = pixel(CORNERS[b], position, rotation);
      VanishingLine.fromDto(`${cameraName}-${a}-${b}`, viewpoint, axis, { u: ua, v: va }, { u: ub, v: vb });
    }
  }
  return { project, points };
}

function maxReprojectionError(project: Project): number {
  let worst = 0;
  for (const viewpoint of project.viewpoints) {
    const intrinsics: PlainCameraIntrinsics = {
      ...INTRINSICS,
      fx: viewpoint.focalLength,
      fy: viewpoint.focalLength * viewpoint.aspectRatio,
      cx: viewpoint.principalPointX,
      cy: viewpoint.principalPointY,
    };
    for (const ip of viewpoint.imagePoints) {
      const xyz = (ip.worldPoint as WorldPoint).optimizedXyz!;
      const p = projectPointToPixel(xyz, viewpoint.position, viewpoint.rotation, intrinsics);
      expect(p).not.toBeNull();
      worst = Math.max(worst, Math.hypot(p![0] - ip.u, p![1] - ip.v));
    }
  }
  return worst;
}

async function solveAndCheck(locked: Record<string, Vec3>, cameraOrder: string[]): Promise<void> {
  const { project, points } = buildBox(locked, cameraOrder);
  await optimizeProject(project, OPTIMIZE_PROJECT_DEFAULTS);

  for (const wp of points.values()) {
    const xyz = wp.optimizedXyz!;
    expect(xyz).toBeDefined();
    wp.lockedXyz.forEach((lock, axis) => {
      if (lock !== null) expect(xyz[axis]).toBeCloseTo(lock, 6);
    });
  }
  // Up is +Y and +Z points to +Z, whichever of them was free.
  expect(points.get('Y')!.optimizedXyz![1]).toBeGreaterThan(0);
  expect(points.get('Z')!.optimizedXyz![2]).toBeGreaterThan(0);
  for (const [name, xyz] of Object.entries(CORNERS)) {
    const solved = points.get(name)!.optimizedXyz!;
    for (let axis = 0; axis < 3; axis++) expect(solved[axis]).toBeCloseTo(xyz[axis], 1);
  }
  for (const viewpoint of project.viewpoints) {
    expect(Math.abs(viewpoint.focalLength - FOCAL) / FOCAL).toBeLessThan(0.01);
  }
  expect(maxReprojectionError(project)).toBeLessThan(0.5);
}

describe('Right-handed synthetic box', () => {
  it('O, X, Y, Z locked', async () => {
    await solveAndCheck({ O: CORNERS.O, X: CORNERS.X, Y: CORNERS.Y, Z: CORNERS.Z }, ['Left', 'Right']);
  });

  it('O, X, Z locked: Y comes out up', async () => {
    await solveAndCheck({ O: CORNERS.O, X: CORNERS.X, Z: CORNERS.Z }, ['Left', 'Right']);
  });

  it('O, X, Y locked: Z comes out right-handed', async () => {
    await solveAndCheck({ O: CORNERS.O, X: CORNERS.X, Y: CORNERS.Y }, ['Left', 'Right']);
  });

  it('camera order reversed', async () => {
    await solveAndCheck({ O: CORNERS.O, X: CORNERS.X, Y: CORNERS.Y, Z: CORNERS.Z }, ['Right', 'Left']);
  });
});

describe('Camera model round trip', () => {
  it('pixel -> ray -> pixel is the identity', () => {
    const position: Vec3 = [3, -2, -15];
    const rotation = lookAtBox(position);
    const intrinsics: PlainCameraIntrinsics = { ...INTRINSICS, fy: FOCAL * 1.02, cx: 951, cy: 548 };
    // Camera-to-world rotation is the conjugate quaternion.
    const toWorld = { w: rotation[0], x: -rotation[1], y: -rotation[2], z: -rotation[3] };
    for (const [u, v] of [[0, 0], [WIDTH, 0], [123.4, 987.6], [WIDTH / 2, HEIGHT / 2], [1800, 1000]]) {
      const ray = pixelToCameraRay(u, v, intrinsics);
      const dir = quatRotate(toWorld, { x: ray[0], y: ray[1], z: ray[2] });
      for (const depth of [1, 7.5, 40]) {
        const world: Vec3 = [position[0] + dir.x * depth, position[1] + dir.y * depth, position[2] + dir.z * depth];
        const p = projectPointToPixel(world, position, rotation, intrinsics)!;
        expect(p[0]).toBeCloseTo(u, 8);
        expect(p[1]).toBeCloseTo(v, 8);
      }
    }
  });

  it('a camera looking at the box sees +Y above its centre', () => {
    const position = CAMERAS[0].position;
    const rotation = lookAtBox(position);
    const [, vCentre] = pixel([S / 2, S / 2, S / 2], position, rotation);
    const [, vAbove] = pixel([S / 2, S, S / 2], position, rotation);
    expect(vAbove).toBeLessThan(vCentre);
  });
});
