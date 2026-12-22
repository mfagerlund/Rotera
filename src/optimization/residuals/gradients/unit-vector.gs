// Unit length of a free direction vector
// Residual: |n|² - 1

function unit_vector_residual(n∇: {x, y, z}) {
  return n.x * n.x + n.y * n.y + n.z * n.z - 1
}
