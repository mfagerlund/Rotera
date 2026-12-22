// Perpendicular lines residual
// Line A runs from pA to pB, line B from pC to pD
// Residual: dot(dirA, dirB) / (|dirA| * |dirB|) * scale (cosine of the angle between the lines)
// Undefined for a line without length; the provider guards that case

function perpendicular_lines(pA∇: {x, y, z}, pB∇: {x, y, z}, pC∇: {x, y, z}, pD∇: {x, y, z}, scale) {
  // Line directions
  ax = pB.x - pA.x
  ay = pB.y - pA.y
  az = pB.z - pA.z
  bx = pD.x - pC.x
  by = pD.y - pC.y
  bz = pD.z - pC.z

  // Product of the two lengths
  lengths = sqrt(ax * ax + ay * ay + az * az) * sqrt(bx * bx + by * by + bz * bz)

  return scale * (ax * bx + ay * by + az * bz) / lengths
}
