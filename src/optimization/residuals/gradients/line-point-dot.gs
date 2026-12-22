// A point at a fraction s of the way from a to b, dotted with a constant vector g.
// With g = dResidual/dPoint this is the chain rule from a point of the line to the two ends of the line and the fraction.

function line_point_dot(a∇: {x, y, z}, b∇: {x, y, z}, s∇, g: {x, y, z}) {
  px = a.x + s * (b.x - a.x)
  py = a.y + s * (b.y - a.y)
  pz = a.z + s * (b.z - a.z)
  return px * g.x + py * g.y + pz * g.z
}
