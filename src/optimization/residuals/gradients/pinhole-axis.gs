// Pinhole reprojection residual of one image axis, w.r.t. the camera position only (rotation held).
// axisRow is the rotation matrix row of the image axis (row 0 for u, row 1 for v), depthRow is row 2.
// The caller skips points with depth <= 0.
function pinhole_axis(position∇: {x, y, z}, point: {x, y, z}, axisRow: {x, y, z}, depthRow: {x, y, z}, focal, center, observed) {
  tx = point.x - position.x
  ty = point.y - position.y
  tz = point.z - position.z
  along = axisRow.x * tx + axisRow.y * ty + axisRow.z * tz
  depth = depthRow.x * tx + depthRow.y * ty + depthRow.z * tz
  return center + focal * (along / depth) - observed
}
