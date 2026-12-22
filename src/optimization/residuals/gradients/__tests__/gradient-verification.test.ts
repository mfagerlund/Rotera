/**
 * Gradient Verification Tests
 *
 * Every analytical gradient the solver uses is checked against central finite
 * differences of its own `value`. The functions under test are the real generated
 * ones (imported), never inline copies: a copy cannot catch a generator bug.
 */

import * as g from '../index';
import { reprojection_u_dcam_grad } from '../reprojection-u-dcam-gradient';
import { reprojection_v_dcam_grad } from '../reprojection-v-dcam-gradient';
import { rotated_dot_grad } from '../rotated-dot-gradient';
import { line_point_dot_grad } from '../line-point-dot-gradient';
import { marker_arm_dot_grad } from '../marker-arm-dot-gradient';
import { pinhole_axis_grad } from '../pinhole-axis-gradient';
import { point_to_plane_distance_grad } from '../point-to-plane-distance-gradient';
import { vanishing_line_residual_grad } from '../vanishing-line-gradient';

type Vec = { [component: string]: number };
type Arg = number | Vec;
type GradResult = { value: number; [key: string]: number | Vec };
type GradFn = (...args: never[]) => unknown;

interface Case {
  name: string;
  fn: GradFn;
  /** Ordered [parameterName, value]; the gradient of parameter `p` is the result field `d<p>`. */
  args: [string, Arg][];
}

const P = (x: number, y: number, z: number): Vec => ({ x, y, z });
const Q = (w: number, x: number, y: number, z: number): Vec => {
  const n = Math.hypot(w, x, y, z);
  return { w: w / n, x: x / n, y: y / n, z: z / n };
};

const a = P(0.3, -1.2, 2.1);
const b = P(1.7, 0.4, -0.6);
const c = P(-0.8, 2.2, 0.9);
const d = P(0.5, 0.7, 1.9);
const q = Q(0.8, 0.3, -0.4, 0.2);


const cases: Case[] = [
  { name: 'distance', fn: g.distance_residual_grad, args: [['p1', a], ['p2', b], ['target', 1.3]] },
  { name: 'fixed_point_x', fn: g.fixed_point_x_grad, args: [['p', a], ['tx', 0.2]] },
  { name: 'fixed_point_y', fn: g.fixed_point_y_grad, args: [['p', a], ['ty', 0.2]] },
  { name: 'fixed_point_z', fn: g.fixed_point_z_grad, args: [['p', a], ['tz', 0.2]] },
  { name: 'angle', fn: g.angle_residual_grad, args: [['pointA', a], ['vertex', b], ['pointC', c], ['targetRadians', 0.9]] },
  { name: 'collinear_x', fn: g.collinear_x_grad, args: [['p0', a], ['p1', b], ['p2', c]] },
  { name: 'collinear_y', fn: g.collinear_y_grad, args: [['p0', a], ['p1', b], ['p2', c]] },
  { name: 'collinear_z', fn: g.collinear_z_grad, args: [['p0', a], ['p1', b], ['p2', c]] },
  { name: 'point_to_plane', fn: point_to_plane_distance_grad, args: [['a', a], ['b', b], ['c', c], ['p', d]] },
  { name: 'quat_norm', fn: g.quat_norm_residual_grad, args: [['q', { w: 0.9, x: 0.3, y: -0.4, z: 0.2 }]] },
  { name: 'line_direction_x_y', fn: g.line_direction_x_y_grad, args: [['pA', a], ['pB', b], ['scale', 1.5]] },
  { name: 'line_direction_x_z', fn: g.line_direction_x_z_grad, args: [['pA', a], ['pB', b], ['scale', 1.5]] },
  { name: 'line_direction_y_x', fn: g.line_direction_y_x_grad, args: [['pA', a], ['pB', b], ['scale', 1.5]] },
  { name: 'line_direction_y_z', fn: g.line_direction_y_z_grad, args: [['pA', a], ['pB', b], ['scale', 1.5]] },
  { name: 'line_direction_z_x', fn: g.line_direction_z_x_grad, args: [['pA', a], ['pB', b], ['scale', 1.5]] },
  { name: 'line_direction_z_y', fn: g.line_direction_z_y_grad, args: [['pA', a], ['pB', b], ['scale', 1.5]] },
  { name: 'line_direction_xy', fn: g.line_direction_xy_grad, args: [['pA', a], ['pB', b], ['scale', 1.5]] },
  { name: 'line_direction_xz', fn: g.line_direction_xz_grad, args: [['pA', a], ['pB', b], ['scale', 1.5]] },
  { name: 'line_direction_yz', fn: g.line_direction_yz_grad, args: [['pA', a], ['pB', b], ['scale', 1.5]] },
  { name: 'line_length', fn: g.line_length_grad, args: [['pA', a], ['pB', b], ['targetLength', 1.1], ['scale', 2]] },
  { name: 'coincident_point_x', fn: g.coincident_point_x_grad, args: [['pA', a], ['pB', b], ['pP', c], ['scale', 1.5]] },
  { name: 'coincident_point_y', fn: g.coincident_point_y_grad, args: [['pA', a], ['pB', b], ['pP', c], ['scale', 1.5]] },
  { name: 'coincident_point_z', fn: g.coincident_point_z_grad, args: [['pA', a], ['pB', b], ['pP', c], ['scale', 1.5]] },
  {
    name: 'reprojection_u_dcam', fn: reprojection_u_dcam_grad,
    args: [['camX', 0.4], ['camY', -0.3], ['camZ', 2.5], ['focal', 800], ['center', 320], ['k1', 0.1], ['k2', -0.05], ['k3', 0.01], ['p1', 0.002], ['p2', -0.001], ['observedU', 400]],
  },
  {
    name: 'reprojection_v_dcam', fn: reprojection_v_dcam_grad,
    args: [['camX', 0.4], ['camY', -0.3], ['camZ', 2.5], ['focal', 800], ['center', 240], ['k1', 0.1], ['k2', -0.05], ['k3', 0.01], ['p1', 0.002], ['p2', -0.001], ['observedV', 200]],
  },
  { name: 'line_point_dot', fn: line_point_dot_grad, args: [['a', a], ['b', b], ['s', 0.3], ['g', c]] },
  { name: 'marker_arm_dot', fn: marker_arm_dot_grad, args: [['offset', a], ['edge', 1.7], ['q', { w: 0.9, x: 0.3, y: -0.4, z: 0.2 }], ['g', c]] },
  { name: 'rotated_dot', fn: rotated_dot_grad, args: [['t', a], ['q', { w: 0.9, x: 0.3, y: -0.4, z: 0.2 }], ['g', c]] },
  {
    name: 'pinhole_axis', fn: pinhole_axis_grad,
    args: [['position', a], ['point', P(0.9, 0.2, 6)], ['axisRow', P(0.96, 0, -0.28)], ['depthRow', P(0.28, 0, 0.96)], ['focal', 800], ['center', 320], ['observed', 400]],
  },
  { name: 'vanishing_line', fn: vanishing_line_residual_grad, args: [['q', q], ['axis', P(1, 0, 0)], ['obsU', 0.3], ['obsV', -0.2], ['weight', 2]] },
];

function call(fn: GradFn, args: [string, Arg][]): GradResult {
  return (fn as (...xs: Arg[]) => GradResult)(...args.map(([, v]) => v));
}

/** Replace one scalar (component `key` of argument `i`, or the argument itself) by `value`. */
function perturbed(args: [string, Arg][], i: number, key: string | null, delta: number): [string, Arg][] {
  return args.map(([name, v], j): [string, Arg] => {
    if (j !== i) return [name, v];
    if (typeof v === 'number') return [name, v + delta];
    return [name, { ...v, [key as string]: v[key as string] + delta }];
  });
}

const EPS = 1e-6;

describe('analytical gradients match central finite differences', () => {
  it.each(cases.map(c => [c.name, c] as const))('%s', (_name, tc) => {
    const result = call(tc.fn, tc.args);
    let checked = 0;
    tc.args.forEach(([name, v], i) => {
      const grad = result[`d${name}`];
      if (grad === undefined) return;
      const keys = typeof v === 'number' ? [null] : Object.keys(v);
      for (const key of keys) {
        const fd = (call(tc.fn, perturbed(tc.args, i, key, EPS)).value - call(tc.fn, perturbed(tc.args, i, key, -EPS)).value) / (2 * EPS);
        const analytical = key === null ? (grad as number) : (grad as Vec)[key];
        const scale = Math.max(1, Math.abs(fd));
        if (Math.abs(analytical - fd) > 1e-5 * scale) {
          throw new Error(`${tc.name} d${name}${key ? '.' + key : ''}: analytical ${analytical}, finite difference ${fd}`);
        }
        checked++;
      }
    });
    expect(checked).toBeGreaterThan(0);
  });
});
