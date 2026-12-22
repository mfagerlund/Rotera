// g . arm: the gradient g of a residual on a marker corner, pulled back to the marker's edge and rotation.
// The corner is position + arm with arm = edge R(q) offset / |q|^2, offset being the corner of a square with edge 1. R(q) is the general formula of
// analytical/quat-rotate.ts, which scales by |q|^2; the division keeps the marker at its edge length
// while the solver tries steps that leave q at another length than 1.
function marker_arm_dot(offset: {x, y, z}, edge∇, q∇: {w, x, y, z}, g: {x, y, z}) {
  ww = q.w * q.w
  xx = q.x * q.x
  yy = q.y * q.y
  zz = q.z * q.z
  armX = (ww + xx - yy - zz) * offset.x + 2 * (q.x * q.y - q.w * q.z) * offset.y + 2 * (q.x * q.z + q.w * q.y) * offset.z
  armY = 2 * (q.x * q.y + q.w * q.z) * offset.x + (ww - xx + yy - zz) * offset.y + 2 * (q.y * q.z - q.w * q.x) * offset.z
  armZ = 2 * (q.x * q.z - q.w * q.y) * offset.x + 2 * (q.y * q.z + q.w * q.x) * offset.y + (ww - xx - yy + zz) * offset.z
  return edge * (g.x * armX + g.y * armY + g.z * armZ) / (ww + xx + yy + zz)
}
