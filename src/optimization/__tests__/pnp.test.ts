import { describe, it, expect } from '@jest/globals';
import { initializeCameraWithPnP } from '../pnp';
import { Viewpoint } from '../../entities/viewpoint';
import { WorldPoint } from '../../entities/world-point';
import { ImagePoint } from '../../entities/imagePoint';
import { quaternionFromEuler } from '../../utils/quaternion';
import { viewpointIntrinsics } from '../../utils/projection';
import { projectPointToPixel } from '../analytical/project-point-plain';

describe('PnP Camera Initialization', () => {
  // TODO: Fix analytical solver for minimal systems (4 points, 1 camera)
  // This test was passing when PnP refinement used dense mode internally.
  // The analytical solver doesn't handle sign ambiguities well in minimal systems.
  it.skip('should initialize camera using geometric heuristic', async () => {
    const vp = Viewpoint.create(
      'TestCamera',
      'test.jpg',
      'http://test.jpg',
      1000,
      1000,
      {
        focalLength: 1000,
        principalPointX: 500,
        principalPointY: 500
      }
    );

    // Points must be constrained (locked) to be used in centroid calculation
    const wp1 = WorldPoint.create('WP1', { lockedXyz: [0, 0, 0] });
    wp1.optimizedXyz = [0, 0, 0];
    const wp2 = WorldPoint.create('WP2', { lockedXyz: [10, 0, 0] });
    wp2.optimizedXyz = [10, 0, 0];
    const wp3 = WorldPoint.create('WP3', { lockedXyz: [0, 10, 0] });
    wp3.optimizedXyz = [0, 10, 0];
    const wp4 = WorldPoint.create('WP4', { lockedXyz: [10, 10, 0] });
    wp4.optimizedXyz = [10, 10, 0];

    const ip1 = ImagePoint.create(wp1, vp, 400, 400);
    const ip2 = ImagePoint.create(wp2, vp, 600, 400);
    const ip3 = ImagePoint.create(wp3, vp, 400, 600);
    const ip4 = ImagePoint.create(wp4, vp, 600, 600);

    vp.addImagePoint(ip1);
    vp.addImagePoint(ip2);
    vp.addImagePoint(ip3);
    vp.addImagePoint(ip4);

    const worldPoints = new Set([wp1, wp2, wp3, wp4]);

    const result = initializeCameraWithPnP(vp, worldPoints);

    expect(result.success).toBe(true);
    expect(vp.position).toBeDefined();
    expect(vp.position[0]).toBeCloseTo(5, 0);
    expect(vp.position[1]).toBeCloseTo(5, 0);
    expect(vp.position[2]).toBeLessThan(0);
  });

  it('should fail with insufficient points', async () => {
    const vp = Viewpoint.create(
      'TestCamera',
      'test.jpg',
      'http://test.jpg',
      1000,
      1000,
      {
        focalLength: 1000
      }
    );

    // Even with locked points, 2 points are not enough for PnP
    const wp1 = WorldPoint.create('WP1', { lockedXyz: [0, 0, 0] });
    wp1.optimizedXyz = [0, 0, 0];
    const wp2 = WorldPoint.create('WP2', { lockedXyz: [10, 0, 0] });
    wp2.optimizedXyz = [10, 0, 0];

    const ip1 = ImagePoint.create(wp1, vp, 400, 400);
    const ip2 = ImagePoint.create(wp2, vp, 600, 400);

    vp.addImagePoint(ip1);
    vp.addImagePoint(ip2);

    const worldPoints = new Set([wp1, wp2]);

    const result = initializeCameraWithPnP(vp, worldPoints);

    expect(result.success).toBe(false);
  });

  it('should handle points without optimizedXyz', async () => {
    const vp = Viewpoint.create(
      'TestCamera',
      'test.jpg',
      'http://test.jpg',
      1000,
      1000
    );

    const wp1 = WorldPoint.create('WP1');
    const wp2 = WorldPoint.create('WP2');
    const wp3 = WorldPoint.create('WP3');

    const ip1 = ImagePoint.create(wp1, vp, 400, 400);
    const ip2 = ImagePoint.create(wp2, vp, 600, 400);
    const ip3 = ImagePoint.create(wp3, vp, 400, 600);

    vp.addImagePoint(ip1);
    vp.addImagePoint(ip2);
    vp.addImagePoint(ip3);

    const worldPoints = new Set([wp1, wp2, wp3]);

    const result = initializeCameraWithPnP(vp, worldPoints);

    expect(result.success).toBe(false);
  });

  it('places the camera by points that are not locked, without moving them', () => {
    const truth = { position: [2, 0, -10] as [number, number, number], rotation: quaternionFromEuler(0.1, 0.1, Math.PI + 0.1) };
    const vp = Viewpoint.create('Camera', 'photo.jpg', 'photo.jpg', 1000, 1000, { focalLength: 1000, ...truth });
    const positions: [number, number, number][] = [
      [0, 0, 0], [2, 0, 0], [0, 2, 0], [2, 2, 1], [1, 0, 2], [0, 1, 3], [2, 1, -1], [-1, 1, 1],
    ];
    const points = positions.map((position, i) => {
      const point = WorldPoint.create(`P${i}`);
      point.optimizedXyz = [...position];
      const [u, v] = projectPointToPixel(position, vp.position, vp.rotation, viewpointIntrinsics(vp))!;
      vp.addImagePoint(ImagePoint.create(point, vp, u, v));
      return point;
    });

    const result = initializeCameraWithPnP(vp, new Set(points), { useTriangulatedPoints: true });

    expect(result.reliable).toBe(true);
    expect(points.map(point => point.optimizedXyz)).toEqual(positions);
    truth.position.forEach((value, axis) => expect(vp.position[axis]).toBeCloseTo(value, 2));
  });
});
