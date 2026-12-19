/**
 * Regression test for single-camera optimization producing points behind camera.
 *
 * BUG: Optimization reports good residuals, but when visualizing the camera overlay,
 * the image points don't align with the image. This happens when world points are
 * positioned behind the camera plane (negative Z in camera coordinates).
 *
 * DETECTION: every observed world point must have positive depth in the solved camera.
 *
 * Fixture: Farnsworth House with 1 camera, vanishing lines, axis-aligned line constraints.
 */
import { describe, it, expect } from '@jest/globals';
import { loadProjectFromJson } from '../../store/project-serialization';
import { optimizeProject } from '../optimize-project';
import { projectPointToPixel } from '../analytical/project-point-plain';
import { viewpointIntrinsics, worldToCamera } from '../../utils/projection';
import { WorldPoint } from '../../entities/world-point';
import { Viewpoint } from '../../entities/viewpoint';
import { ImagePoint } from '../../entities/imagePoint';
import * as fs from 'fs';
import * as path from 'path';

describe('Single-Camera Behind-Points Regression', () => {
  const fixturePath = path.join(__dirname, 'fixtures', 'farnsworth-house-5.rotera');

  it('should load the fixture correctly', () => {
    if (!fs.existsSync(fixturePath)) {
      console.log('Fixture file not found, skipping test');
      return;
    }

    const fixtureJson = fs.readFileSync(fixturePath, 'utf-8');
    const project = loadProjectFromJson(fixtureJson);

    expect(project.viewpoints.size).toBe(1);
    expect(project.worldPoints.size).toBeGreaterThan(10);
    expect(project.imagePoints.size).toBeGreaterThan(10);
    expect(project.lines.size).toBeGreaterThan(5);

    const vp = Array.from(project.viewpoints)[0] as Viewpoint;
    expect(vp.vanishingLines.size).toBeGreaterThan(0);
  });

  it('should not have world points behind camera after optimization', async () => {
    if (!fs.existsSync(fixturePath)) {
      console.log('Fixture file not found, skipping test');
      return;
    }

    const fixtureJson = fs.readFileSync(fixturePath, 'utf-8');
    const project = loadProjectFromJson(fixtureJson);

    const result = await optimizeProject(project, {
      maxIterations: 1000,
      tolerance: 1e-6,
      damping: 0.1,
      verbose: false,
      autoInitializeCameras: true,
      autoInitializeWorldPoints: true,
      maxAttempts: 3,
    });

    console.log(`[Optimization] iter=${result.iterations}, residual=${result.residual.toFixed(2)}, converged=${result.converged}`);

    const vp = Array.from(project.viewpoints)[0] as Viewpoint;

    const observedPoints = new Set<WorldPoint>();
    for (const ip of project.imagePoints) {
      observedPoints.add((ip as ImagePoint).worldPoint as WorldPoint);
    }

    let observedBehindCount = 0;
    const behindDetails: string[] = [];

    for (const wp of observedPoints) {
      if (!wp.optimizedXyz) continue;
      const camZ = worldToCamera(wp.optimizedXyz as [number, number, number], vp)[2];
      if (camZ < 0.099) {
        observedBehindCount++;
        behindDetails.push(`${wp.getName()}: camZ=${camZ}, world=[${wp.optimizedXyz?.join(',')}]`);
      }
    }

    if (observedBehindCount > 0) {
      throw new Error(`[Behind Camera] ${observedBehindCount} observed points behind camera (cam at [${vp.position.map(p=>p.toFixed(2)).join(',')}]): ${behindDetails.join('; ')}`);
    }

    expect(observedBehindCount).toBe(0);
  });

  it('should have reasonable reprojection errors', async () => {
    if (!fs.existsSync(fixturePath)) {
      console.log('Fixture file not found, skipping test');
      return;
    }

    const fixtureJson = fs.readFileSync(fixturePath, 'utf-8');
    const project = loadProjectFromJson(fixtureJson);

    await optimizeProject(project, {
      maxIterations: 1000,
      tolerance: 1e-6,
      damping: 0.1,
      verbose: false,
      autoInitializeCameras: true,
      autoInitializeWorldPoints: true,
      maxAttempts: 3,
    });

    const vp = Array.from(project.viewpoints)[0] as Viewpoint;

    const intrinsics = viewpointIntrinsics(vp);

    const errors: number[] = [];
    let behindCamera = 0;

    for (const ip of project.imagePoints) {
      const imagePoint = ip as ImagePoint;
      const wp = imagePoint.worldPoint as WorldPoint;
      if (!wp.optimizedXyz) continue;

      const projected = projectPointToPixel(
        wp.optimizedXyz as [number, number, number],
        vp.position as [number, number, number],
        vp.rotation as [number, number, number, number],
        intrinsics
      );

      if (projected) {
        const du = projected[0] - imagePoint.u;
        const dv = projected[1] - imagePoint.v;
        const error = Math.sqrt(du * du + dv * dv);
        errors.push(error);
      } else {
        behindCamera++;
      }
    }

    // Sort errors and compute statistics
    errors.sort((a, b) => a - b);
    const median = errors.length > 0 ? errors[Math.floor(errors.length / 2)] : Infinity;

    console.log(`[Reprojection] median=${median.toFixed(1)}px, behind=${behindCamera}/${errors.length + behindCamera}`);

    // Behind-camera check is covered by "should not have world points behind camera" test.
    // projectPointToPixel uses NEAR_PLANE=0.1 which may reject borderline points.
    expect(behindCamera).toBeLessThanOrEqual(2);

    // Should have reasonable median error (under 20px for this scene)
    expect(median).toBeLessThan(20);
  });

  it('should produce consistent camera position (not at origin)', async () => {
    if (!fs.existsSync(fixturePath)) {
      console.log('Fixture file not found, skipping test');
      return;
    }

    const fixtureJson = fs.readFileSync(fixturePath, 'utf-8');
    const project = loadProjectFromJson(fixtureJson);

    await optimizeProject(project, {
      maxIterations: 1000,
      tolerance: 1e-6,
      damping: 0.1,
      verbose: false,
      autoInitializeCameras: true,
      autoInitializeWorldPoints: true,
      maxAttempts: 3,
    });

    const vp = Array.from(project.viewpoints)[0] as Viewpoint;

    // Camera should not be at origin (that would indicate initialization failure)
    const distFromOrigin = Math.sqrt(
      vp.position[0] ** 2 + vp.position[1] ** 2 + vp.position[2] ** 2
    );

    console.log(`[Camera] position: [${vp.position.map(p => p.toFixed(2)).join(', ')}], dist=${distFromOrigin.toFixed(2)}`);

    expect(distFromOrigin).toBeGreaterThan(0.1);
  });
});
