import * as fs from 'fs'
import * as path from 'path'
import { loadProjectFromJson } from '../../store/project-serialization'
import type { Project } from '../../entities/project'
import { optimizeProject, OptimizeProjectOptions, OptimizeProjectResult, OPTIMIZE_PROJECT_DEFAULTS } from '../optimize-project'
import { fineTuneProject } from '../fine-tune'
import { detectOutliers } from '../outlier-detection'

const FIXTURES_DIR = path.join(__dirname, 'fixtures', 'Calibration')

// PRODUCTION SETTINGS - imported from source of truth
// This MUST match production or tests are meaningless!
const PRODUCTION_OPTIONS: OptimizeProjectOptions = {
  ...OPTIMIZE_PROJECT_DEFAULTS,
  verbose: false
}

// Every lock must hold with its sign (the solver also throws on this; the test states it).
function expectLocksHeld(project: Project) {
  for (const wp of project.worldPoints) {
    wp.lockedXyz.forEach((locked, axis) => {
      if (locked === null) return
      expect(wp.optimizedXyz).toBeDefined()
      expect(Math.abs(wp.optimizedXyz![axis] - locked)).toBeLessThan(1e-6 * Math.max(1, Math.abs(locked)))
    })
  }
}

// The clicks the solver reports as not fitting the rest of the project
function suspectNames(result: OptimizeProjectResult) {
  return result.outliers?.map(o => `${o.worldPointName}@${o.viewpointName}`)
}

// Core test function - no shared state, safe for concurrent execution
async function runTest(filename: string, maxMedianError: number, options: OptimizeProjectOptions = PRODUCTION_OPTIONS) {
  const jsonPath = path.join(FIXTURES_DIR, filename)

  if (!fs.existsSync(jsonPath)) {
    throw new Error(`Fixture not found: ${jsonPath}`)
  }

  const jsonData = fs.readFileSync(jsonPath, 'utf8')
  const project = loadProjectFromJson(jsonData)

  const result = await optimizeProject(project, options)

  expectLocksHeld(project)

  expect(result.medianReprojectionError).toBeDefined()
  expect(result.medianReprojectionError!).toBeLessThan(maxMedianError)

  // Fine-tune and verify loss doesn't increase
  const errorBeforeFineTune = result.medianReprojectionError!
  fineTuneProject(project, { verbose: false, lockCameraPoses: true })
  const { medianError: errorAfterFineTune } = detectOutliers(project, 3.0)

  // Allow 0.5px tolerance
  const tolerance = 0.5
  expect(errorAfterFineTune).toBeLessThanOrEqual(errorBeforeFineTune + tolerance)

  return result
}

describe('Regression - Calibration', () => {
  // ============================================
  // CONCURRENT TESTS - these run in parallel
  // ============================================

  it.concurrent('Fixture With 2 Images.json', async () => {
    const result = await runTest('Fixture With 2 Images.json', 2)
    expect(suspectNames(result)).toEqual(['OZ@C2'])
  })

  it.concurrent('Fixture With 2 Image 2.json', async () => {
    await runTest('Fixture With 2 Image 2.json', 2)
  })

  it.concurrent('Fixture With 2-1 Image 2.json', async () => {
    const result = await runTest('Fixture With 2-1 Image 2.json', 2)
    expect(suspectNames(result)).toEqual([])
  })

  it.concurrent('Full Solve.json', async () => {
    await runTest('Full Solve.json', 2)
  })

  it.concurrent('No Vanisining Lines.json', async () => {
    await runTest('No Vanisining Lines.json', 2)
  })

  it.concurrent('No Vanisining Lines Now With VL.json', async () => {
    await runTest('No Vanisining Lines Now With VL.json', 2)
  })

  it.concurrent('VL And non VL.json', async () => {
    await runTest('VL And non VL.json', 2)
  })

  it.concurrent('Six Points and VL.json', async () => {
    await runTest('Six Points and VL.json', 2)
  })

  it.concurrent('Fixture With 2 Images - branching.json', async () => {
    await runTest('Fixture With 2 Images - branching.json', 2)
  })

  it.concurrent('Balcony House X,Y and Z Lines.json', async () => {
    await runTest('Balcony House X,Y and Z Lines.json', 2)
  })

  // Non-concurrent: underconstrained geometry is sensitive to seeded RNG interleaving
  it('Balcony House Z Line.json', async () => {
    await runTest('Balcony House Z Line.json', 10)  // Relaxed - underconstrained geometry
  })

  it.concurrent('Minimal 2 Image 2 Axis Degenerate.json', async () => {
    await runTest('Minimal 2 Image 2 Axis Degenerate.json', 2)
  })

  it.concurrent('Tower 2 - O-Y Distance.json', async () => {
    await runTest('Tower 2 - O-Y Distance.json', 2)
  })

  it.concurrent('Balcony House Y Line Fast.json', async () => {
    await runTest('Balcony House Y Line Fast.json', 2)
  })

  it.concurrent('Tower 2.json', async () => {
    await runTest('Tower 2.json', 2)
  })

  it.concurrent('Tower 2 With Roof.json', async () => {
    await runTest('Tower 2 With Roof.json', 2)
  })

  it.concurrent('2 Loose.json', async () => {
    await runTest('2 Loose.json', 2)
  })

  // The first start group ends in a poor local minimum (1.7px); a later one solves it.
  it.concurrent('Minimal 2 Image 2 Axis.rotera', async () => {
    await runTest('Minimal 2 Image 2 Axis.rotera', 0.5)
  })

  // Possibly cropped image: the principal point must not run off from a rough start (1.5px).
  // Non-concurrent: single-camera PnP uses the seeded RNG.
  it('Tower 1, 1 Img.rotera', async () => {
    await runTest('Tower 1, 1 Img.rotera', 0.5)
  })

  // Non-concurrent: multi-camera late PnP is sensitive to seeded RNG interleaving
  // Relaxed from 2→2.5: PnP reliable-point filter excludes 4 points visible only in
  // the PnP camera (not in initialized camera), which slightly reduces PnP accuracy.
  // This tradeoff is worthwhile: it prevents unreliable single-camera points from
  // poisoning PnP (Battery Holder: 40px→1px).
  it('Crossing.rotera', async () => {
    const result = await runTest('Crossing.rotera', 2.5)
    expect(suspectNames(result)).toEqual(['WP7@farnsworth-5', 'WP1@farnsworth-5'])
  })

  // ============================================
  // TESTS WITH CUSTOM ASSERTIONS - concurrent OK
  // ============================================

  it.concurrent('Tower 1 - 1 Img.json', async () => {
    const jsonPath = path.join(FIXTURES_DIR, 'Tower 1 - 1 Img.json')
    const jsonData = fs.readFileSync(jsonPath, 'utf8')
    const project = loadProjectFromJson(jsonData)

    const result = await optimizeProject(project, PRODUCTION_OPTIONS)

    expectLocksHeld(project)

    // Single camera should be initialized
    expect(result.camerasInitialized).toBeDefined()
    expect(result.camerasInitialized!.length).toBe(1)

    // Should have reasonable reprojection error (single-camera is harder)
    expect(result.medianReprojectionError).toBeDefined()
    expect(result.medianReprojectionError!).toBeLessThan(3)

    // May have some outliers in single-camera case
    expect(result.outliers?.length ?? 0).toBeLessThan(3)

    // Fine-tune check
    const errorBeforeFineTune = result.medianReprojectionError!
    fineTuneProject(project, { verbose: false, lockCameraPoses: true })
    const { medianError: errorAfterFineTune } = detectOutliers(project, 3.0)
    expect(errorAfterFineTune).toBeLessThanOrEqual(errorBeforeFineTune + 1.0)
  })

  it.concurrent('Three Boxes.json', async () => {
    const jsonPath = path.join(FIXTURES_DIR, 'Three Boxes.json')
    const jsonData = fs.readFileSync(jsonPath, 'utf8')
    const project = loadProjectFromJson(jsonData)

    const result = await optimizeProject(project, PRODUCTION_OPTIONS)

    expectLocksHeld(project)

    // Single camera should be initialized
    expect(result.camerasInitialized).toBeDefined()
    expect(result.camerasInitialized!.length).toBe(1)

    // ~6.4px median error expected (conflicting constraints)
    expect(result.medianReprojectionError).toBeDefined()
    expect(result.medianReprojectionError!).toBeLessThan(8)
  })

  it.concurrent('3 Loose.json', async () => {
    const jsonPath = path.join(FIXTURES_DIR, '3 Loose.json')
    const jsonData = fs.readFileSync(jsonPath, 'utf8')
    const project = loadProjectFromJson(jsonData)

    const result = await optimizeProject(project, PRODUCTION_OPTIONS)

    expectLocksHeld(project)

    // All cameras should be initialized
    expect(result.camerasInitialized).toBeDefined()
    expect(result.camerasInitialized!.sort()).toEqual(['2', '3', '4'])

    // No cameras should be excluded
    expect(result.camerasExcluded).toBeUndefined()

    // Good accuracy expected
    expect(result.medianReprojectionError).toBeDefined()
    expect(result.medianReprojectionError!).toBeLessThan(5)

    // Fine-tune check
    const errorBeforeFineTune = result.medianReprojectionError!
    fineTuneProject(project, { verbose: false, lockCameraPoses: true })
    const { medianError: errorAfterFineTune } = detectOutliers(project, 3.0)
    expect(errorAfterFineTune).toBeLessThanOrEqual(errorBeforeFineTune + 1.0)
  })

  // ============================================
  // ADDITIONAL TESTS
  // ============================================

  it.concurrent('Tower 1 - 1 Img NEW.json', async () => {
    const jsonPath = path.join(FIXTURES_DIR, 'Tower 1 - 1 Img NEW.json')
    const jsonData = fs.readFileSync(jsonPath, 'utf8')
    const project = loadProjectFromJson(jsonData)

    const result = await optimizeProject(project, PRODUCTION_OPTIONS)

    expectLocksHeld(project)

    expect(result.medianReprojectionError).toBeDefined()
    expect(result.medianReprojectionError!).toBeLessThan(3)
  })

  // Post-solve .rotera file - should consistently solve well, not flip between 3px and 1px
  it('Tower 1 - 1 Img.rotera', async () => {
    await runTest('Tower 1 - 1 Img.rotera', 2)
  })

  // Multi-camera with coplanar locked points - PnP must use only reliably-known points.
  // Before the fix, unreliable single-camera world points poisoned PnP (40px→1px).
  // Non-concurrent: runs 3 sequential solves to verify consistency.
  it('Battery Holder 3 Cam.rotera - consistency', async () => {
    const results: number[] = []
    for (let i = 0; i < 3; i++) {
      const jsonPath = path.join(FIXTURES_DIR, 'Battery Holder 3 Cam.rotera')
      const jsonData = fs.readFileSync(jsonPath, 'utf8')
      const project = loadProjectFromJson(jsonData)
      const result = await optimizeProject(project, PRODUCTION_OPTIONS)
      expectLocksHeld(project)
      expect(result.medianReprojectionError).toBeDefined()
      results.push(result.medianReprojectionError!)
    }
    for (const median of results) {
      expect(median).toBeLessThan(3)
    }
    const spread = Math.max(...results) - Math.min(...results)
    expect(spread).toBeLessThan(1)
  })

  // Only one image sees the locked marker corners. Left out of the first solver stage, nothing held the scale: the
  // scene shrank and the corners ended up behind the camera. A 3 px difference in one click decided whether the
  // rest of the solve recovered; with these clicks it threw a solver invariant.
  it.concurrent('Battery Holder Behind.rotera', async () => {
    const result = await runTest('Battery Holder Behind.rotera', 1.5)
    expect(result.rmsReprojectionError!).toBeLessThan(1.5)
  })

  // Every Optimize must start from the same place. The first solve moves the principal points; the second one
  // used to start from them and solved WP7, locked at [0, 0, 10] and joined to the origin by a Z line, to z = 1.99.
  it('Battery Holder Z Line.rotera - solving again gives the same result', async () => {
    const jsonData = fs.readFileSync(path.join(FIXTURES_DIR, 'Battery Holder Z Line.rotera'), 'utf8')
    const project = loadProjectFromJson(jsonData)
    const rms: number[] = []
    for (let i = 0; i < 2; i++) {
      const result = await optimizeProject(project, PRODUCTION_OPTIONS)
      expectLocksHeld(project)
      rms.push(result.rmsReprojectionError!)
    }
    expect(rms[0]).toBeLessThan(1.5)
    expect(rms[1]).toBeCloseTo(rms[0], 6)
  })

  // The next twelve are variants of projects and fixtures that `npm run robustness` found: one click moved, or a click
  // or a line removed. Each failed until the cause in its comment was fixed.

  // The two images share exactly seven points, and the 7-point estimate solved a wrong equation: it threw.
  it.concurrent('Seven Shared Points.rotera', async () => {
    const result = await runTest('Seven Shared Points.rotera', 0.5)
    expect(result.rmsReprojectionError!).toBeLessThan(0.5)
  })

  // After a bad step the solver raised its damping tenfold, crept on in tiny steps and hit the iteration limit.
  it.concurrent('Slow Convergence.rotera', async () => {
    const result = await runTest('Slow Convergence.rotera', 0.5)
    expect(result.converged).toBe(true)
  })

  // Too few shared points for a camera pair, but the lines and locks place the images. It threw.
  it.concurrent('Four Shared Points.rotera', async () => {
    const result = await runTest('Four Shared Points.rotera', 0.5)
    expect(result.rmsReprojectionError!).toBeLessThan(0.5)
  })

  // With three shared points the images are placed from guessed points, and every attempt guessed the same: 6.7 px.
  it.concurrent('Three Shared Points.rotera', async () => {
    const result = await runTest('Three Shared Points.rotera', 0.5)
    expect(result.rmsReprojectionError!).toBeLessThan(0.5)
  })

  // One point's clicks fit best infinitely far away, so it moved outwards until the iteration limit.
  it.concurrent('Point At Infinity.rotera', async () => {
    const result = await runTest('Point At Infinity.rotera', 1)
    expect(result.converged).toBe(true)
  })

  // The first camera pair that fitted loosely was taken instead of the best one: 14 px.
  it.concurrent('Loose Starting Pair.rotera', async () => {
    const result = await runTest('Loose Starting Pair.rotera', 0.5)
    expect(result.rmsReprojectionError!).toBeLessThan(0.5)
  })

  // A point on a line, clicked in one image only, stopped the first solver stage: 33 px.
  it.concurrent('Point On Line In One Image.rotera', async () => {
    const result = await runTest('Point On Line In One Image.rotera', 1)
    expect(result.rmsReprojectionError!).toBeLessThan(1)
  })

  // Every camera pair that fits, and small moves of it, end in the same wrong solution: 3.6 px.
  it.concurrent('Far Starting Pair.rotera', async () => {
    const result = await runTest('Far Starting Pair.rotera', 0.5)
    expect(result.rmsReprojectionError!).toBeLessThan(0.5)
  })

  // A far vanishing point replaced the focal length of the starting pair with a poor one: 21 px.
  it.concurrent('Vanishing Point Far Away.rotera', async () => {
    const result = await runTest('Vanishing Point Far Away.rotera', 2)
    expect(result.rmsReprojectionError!).toBeLessThan(2)
  })

  // The cost fell by a hair every iteration, until the iteration limit.
  it.concurrent('Creeping Point.rotera', async () => {
    const result = await runTest('Creeping Point.rotera', 1)
    expect(result.converged).toBe(true)
  })

  // Every camera pair started from the same guessed focal length and led to a wrong solution: 2.3 px.
  it.concurrent('Wrong Starting Focal Length.rotera', async () => {
    const result = await runTest('Wrong Starting Focal Length.rotera', 1)
    expect(result.rmsReprojectionError!).toBeLessThan(1)
  })

  // The circles' axis is known, but they started from the tilts their outlines allow: 10 px.
  it.concurrent('Spray Can Known Axis.rotera', async () => {
    const result = await runTest('Spray Can Known Axis.rotera', 2)
    expect(result.rmsReprojectionError!).toBeLessThan(2)
  })

  // A real photo with eight markers and three circles on one axis. Single markers have to settle along with the
  // circles before the full solve: without that this one ends at 55 px. Measured: height about 156.6 mm.
  it.concurrent('Spray Can 1 Photo.rotera', async () => {
    const jsonData = fs.readFileSync(path.join(FIXTURES_DIR, 'Spray Can 1 Photo.rotera'), 'utf8')
    const project = loadProjectFromJson(jsonData)
    const result = await optimizeProject(project, PRODUCTION_OPTIONS)
    expectLocksHeld(project)
    expect(result.rmsReprojectionError!).toBeLessThan(1.5)
    const rim = Array.from(project.circles).find(circle => circle.name === 'rim')!
    expect(rim.center.optimizedXyz![1]).toBeGreaterThan(145)
    expect(rim.center.optimizedXyz![1]).toBeLessThan(160)
    expect(2 * rim.radius!).toBeGreaterThan(60)
    expect(2 * rim.radius!).toBeLessThan(63)
  })
})
