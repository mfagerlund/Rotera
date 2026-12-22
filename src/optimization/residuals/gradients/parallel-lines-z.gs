// Parallel lines residual, Z component
// Line A runs from pA to pB, line B from pC to pD
// Residual: cross(dirA, dirB).z / (|dirA| * |dirB|) * scale (sine of the angle between the lines)
// Undefined for a line without length; the provider guards that case

function parallel_lines_z(pA∇: {x, y, z}, pB∇: {x, y, z}, pC∇: {x, y, z}, pD∇: {x, y, z}, scale) {
  // Line directions
  ax = pB.x - pA.x
  ay = pB.y - pA.y
  az = pB.z - pA.z
  bx = pD.x - pC.x
  by = pD.y - pC.y
  bz = pD.z - pC.z

  // Product of the two lengths
  lengths = sqrt(ax * ax + ay * ay + az * az) * sqrt(bx * bx + by * by + bz * bz)

  return scale * (ax * by - ay * bx) / lengths
}
