// g . R(q) t: the camera-space gradient g of a residual pulled back to the pose and the world point.
// With cam = R(q) t, t = worldPoint - cameraPos and g = dResidual/dcam held constant, the gradient of
// this scalar is the chain rule through the camera transform:
//   dResidual/dworldPoint = dt, dResidual/dcameraPos = -dt, dResidual/dq = dq
// R(q) is the general formula of analytical/quat-rotate.ts, which also holds for a non-unit quaternion.
function rotated_dot(t∇: {x, y, z}, q∇: {w, x, y, z}, g: {x, y, z}) {
  ww = q.w * q.w
  xx = q.x * q.x
  yy = q.y * q.y
  zz = q.z * q.z
  camX = (ww + xx - yy - zz) * t.x + 2 * (q.x * q.y - q.w * q.z) * t.y + 2 * (q.x * q.z + q.w * q.y) * t.z
  camY = 2 * (q.x * q.y + q.w * q.z) * t.x + (ww - xx + yy - zz) * t.y + 2 * (q.y * q.z - q.w * q.x) * t.z
  camZ = 2 * (q.x * q.z - q.w * q.y) * t.x + 2 * (q.y * q.z + q.w * q.x) * t.y + (ww - xx - yy + zz) * t.z
  return g.x * camX + g.y * camY + g.z * camZ
}
