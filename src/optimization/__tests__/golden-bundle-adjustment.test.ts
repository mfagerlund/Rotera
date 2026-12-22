import { describe, it, expect } from '@jest/globals';
import { Project } from '../../entities/project';
import { WorldPoint } from '../../entities/world-point';
import { Viewpoint } from '../../entities/viewpoint';
import { ImagePoint } from '../../entities/imagePoint';
import { optimizeProject } from '../optimize-project';
import { projectPointToPixel, PlainCameraIntrinsics } from '../analytical/project-point-plain';

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) | 0;
    return ((state >>> 0) / 4294967296);
  };
}

describe('GOLDEN-7: Full Bundle Adjustment (CORRECT VERSION)', () => {
  it('should recover cameras and points from PnP initialization', async () => {
    const random = seededRandom(42);

    console.log('\n=== GOLDEN-7: Full Bundle Adjustment ===\n');
    console.log('Testing ACTUAL pipeline: cameras and points both FREE to optimize');
    console.log('Ground truth is ONLY for validation, NOT given to solver\n');

    const project = Project.create('Golden Bundle Adjustment');

    const groundTruthCameras = [
      { name: 'Camera1', position: [0, 0, -20] as [number, number, number], rotation: [1, 0, 0, 0] as [number, number, number, number] },
      { name: 'Camera2', position: [20, 2, -20] as [number, number, number], rotation: [1, 0, 0, 0] as [number, number, number, number] }
    ];

    const groundTruthPoints: Array<{ name: string; xyz: [number, number, number] }> = [
      { name: 'WP0', xyz: [0, 0, 0] },
      { name: 'WP1', xyz: [10, 0, 0] },
      { name: 'WP2', xyz: [10, 10, 0] },
      { name: 'WP3', xyz: [0, 10, 0] },
      { name: 'WP4', xyz: [0, 0, 10] },
      { name: 'WP5', xyz: [10, 0, 10] },
      { name: 'WP6', xyz: [10, 10, 10] },
      { name: 'WP7', xyz: [0, 10, 10] }
    ];

    const focalLength = 1000;
    const imageWidth = 1000;
    const imageHeight = 1000;

    console.log('=== GROUND TRUTH (for validation only) ===');
    console.log('\nCameras:');
    groundTruthCameras.forEach(cam => {
      console.log(`  ${cam.name}: position=[${cam.position.join(', ')}]`);
    });
    console.log('\nWorld Points (10x10x10 cube):');
    groundTruthPoints.forEach(pt => {
      console.log(`  ${pt.name}: [${pt.xyz.join(', ')}]`);
    });

    console.log('\n=== STEP 1: Generate synthetic image points ===');

    const cameras: Viewpoint[] = [];
    const worldPoints: WorldPoint[] = [];

    for (const gtCam of groundTruthCameras) {
      const cam = Viewpoint.create(
        gtCam.name,
        `${gtCam.name}.jpg`,
        '',
        imageWidth,
        imageHeight,
        {
          focalLength,
          principalPointX: imageWidth / 2,
          principalPointY: imageHeight / 2,
          position: [0, 0, 0],
          rotation: [1, 0, 0, 0],
          aspectRatio: 1.0
        }
      );
      cameras.push(cam);
      project.addViewpoint(cam);
    }

    for (const gtPt of groundTruthPoints) {
      const wp = WorldPoint.create(gtPt.name, {
        lockedXyz: [null, null, null],
        optimizedXyz: undefined
      });
      worldPoints.push(wp);
      project.addWorldPoint(wp);
    }

    const intrinsics: PlainCameraIntrinsics = {
      fx: focalLength,
      fy: focalLength,
      cx: imageWidth / 2,
      cy: imageHeight / 2,
      k1: 0, k2: 0, k3: 0,
      p1: 0, p2: 0,
    };

    let totalImagePoints = 0;
    for (let camIdx = 0; camIdx < groundTruthCameras.length; camIdx++) {
      const gtCam = groundTruthCameras[camIdx];
      const cam = cameras[camIdx];

      for (let ptIdx = 0; ptIdx < groundTruthPoints.length; ptIdx++) {
        const gtPt = groundTruthPoints[ptIdx];
        const wp = worldPoints[ptIdx];

        const projection = projectPointToPixel(
          gtPt.xyz,
          gtCam.position,
          gtCam.rotation,
          intrinsics
        );

        if (projection) {
          const ip = ImagePoint.create(wp, cam, projection[0], projection[1]);
          project.addImagePoint(ip);
          cam.addImagePoint(ip);
          wp.addImagePoint(ip);
          totalImagePoints++;
        }
      }
    }

    console.log(`Generated ${totalImagePoints} synthetic image points`);

    console.log('\n=== STEP 2: Initialize solver with PERTURBED/UNKNOWN state ===');
    console.log('WP0 at [0,0,0]: LOCKED (coordinate system origin)');
    console.log('WP1 at [10,0,0]: LOCKED (coordinate system scale/orientation)');
    console.log('WP2-WP7: FREE (will be triangulated from cameras)');
    console.log('Cameras: FREE (will be initialized from Essential Matrix + image correspondences)');
    console.log('Camera focal lengths: LOCKED (assume known intrinsics)');

    worldPoints[0].lockedXyz = [0, 0, 0];
    worldPoints[0].optimizedXyz = [0, 0, 0];
    worldPoints[1].lockedXyz = [10, 0, 0];
    worldPoints[1].optimizedXyz = [10, 0, 0];

    console.log('\n=== STEP 3: Run optimizeProject with PnP initialization ===');

    console.log('\nCamera positions BEFORE PnP:');
    cameras.forEach(cam => {
      console.log(`  ${cam.name}: [${cam.position.map(x => x.toFixed(3)).join(', ')}]`);
    });

    console.log('\nWorld point positions BEFORE PnP:');
    worldPoints.forEach(wp => {
      if (wp.optimizedXyz) {
        console.log(`  ${wp.name}: [${wp.optimizedXyz.map(x => x.toFixed(3)).join(', ')}]`);
      }
    });

    const result = await optimizeProject(project, {
      autoInitializeCameras: true,
      autoInitializeWorldPoints: true,
      maxIterations: 500,
      tolerance: 1e-6,
      damping: 1.0,
      verbose: false
    });

    console.log(`\nConverged: ${result.converged}`);
    console.log(`Iterations: ${result.iterations}`);
    console.log(`Final Residual: ${result.residual.toFixed(6)}`);
    if (result.camerasInitialized) {
      console.log(`Cameras initialized: ${result.camerasInitialized.join(', ')}`);
    }

    console.log('\n=== STEP 4: Verification ===');

    console.log('\nCamera Position Errors:');
    console.log('Camera           | Ground Truth Pos        | Final Pos               | Error');
    console.log('-----------------|-------------------------|-------------------------|-------');

    // The two locked points leave the rotation about the X axis free, so it is taken out before comparing
    const [, trueY, trueZ] = groundTruthCameras[0].position;
    const [, foundY, foundZ] = cameras[0].position;
    const turn = Math.atan2(trueZ, trueY) - Math.atan2(foundZ, foundY);
    const turnAboutX = ([x, y, z]: number[]): [number, number, number] => [
      x,
      y * Math.cos(turn) - z * Math.sin(turn),
      y * Math.sin(turn) + z * Math.cos(turn),
    ];

    let maxCameraError = 0;
    for (let i = 0; i < cameras.length; i++) {
      const cam = cameras[i];
      const gt = groundTruthCameras[i];
      const position = turnAboutX(cam.position);
      const dx = position[0] - gt.position[0];
      const dy = position[1] - gt.position[1];
      const dz = position[2] - gt.position[2];
      const error = Math.sqrt(dx * dx + dy * dy + dz * dz);
      maxCameraError = Math.max(maxCameraError, error);

      const gtPosStr = gt.position.map(x => x.toFixed(1)).join(', ');
      const finalPosStr = position.map(x => x.toFixed(1)).join(', ');
      console.log(`${cam.name.padEnd(16)} | [${gtPosStr.padEnd(22)}] | [${finalPosStr.padEnd(22)}] | ${error.toFixed(3)}`);
    }

    console.log('\nWorld Point Position Errors:');
    console.log('Point | Ground Truth          | Final                 | Error');
    console.log('------|----------------------|----------------------|-------');

    let maxPointError = 0;
    for (let i = 0; i < worldPoints.length; i++) {
      const wp = worldPoints[i];
      const gt = groundTruthPoints[i];

      if (!wp.optimizedXyz) {
        console.log(`${wp.name.padEnd(5)} | NO OPTIMIZED XYZ`);
        continue;
      }

      const position = turnAboutX(wp.optimizedXyz);
      const dx = position[0] - gt.xyz[0];
      const dy = position[1] - gt.xyz[1];
      const dz = position[2] - gt.xyz[2];
      const error = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (!wp.isFullyLocked()) {
        maxPointError = Math.max(maxPointError, error);
      }

      const gtStr = gt.xyz.map(x => x.toFixed(1)).join(', ');
      const finalStr = position.map(x => x.toFixed(1)).join(', ');
      const lockedFlag = wp.isFullyLocked() ? ' (LOCKED)' : '';
      console.log(`${wp.name.padEnd(5)} | [${gtStr.padEnd(19)}] | [${finalStr.padEnd(19)}] | ${error.toFixed(3)}${lockedFlag}`);
    }

    console.log(`\nMax camera error: ${maxCameraError.toFixed(3)} units`);
    console.log(`Max point error (excluding locked): ${maxPointError.toFixed(3)} units`);

    expect(maxCameraError).toBeLessThan(0.01);
    expect(maxPointError).toBeLessThan(0.01);

    console.log('\n=== Test completed successfully ===\n');
  });
});
