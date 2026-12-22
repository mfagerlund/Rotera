// A point on a circle, seen from its center, dotted with a constant vector g.
// The point is r (cos t u + sin t v), where k = n / |n|, u is the reference direction made perpendicular to k, and
// v = k x u. n may have any length; ref only has to stay away from parallel to n.
// With g = dResidual/dPoint this is the chain rule from a point of the circle to the circle's normal, radius and angle
// (the gradient for the center is g itself).

function circle_point_dot(n∇: {x, y, z}, ref: {x, y, z}, r∇, t∇, g: {x, y, z}) {
  len = sqrt(n.x * n.x + n.y * n.y + n.z * n.z)
  kx = n.x / len
  ky = n.y / len
  kz = n.z / len
  along = ref.x * kx + ref.y * ky + ref.z * kz
  ax = ref.x - along * kx
  ay = ref.y - along * ky
  az = ref.z - along * kz
  armLen = sqrt(ax * ax + ay * ay + az * az)
  ux = ax / armLen
  uy = ay / armLen
  uz = az / armLen
  vx = ky * uz - kz * uy
  vy = kz * ux - kx * uz
  vz = kx * uy - ky * ux
  gu = g.x * ux + g.y * uy + g.z * uz
  gv = g.x * vx + g.y * vy + g.z * vz
  return r * (cos(t) * gu + sin(t) * gv)
}
