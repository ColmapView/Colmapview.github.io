// The pixel convention every K in WebSfM uses: pixel centres are whole numbers (the
// first pixel's centre is 0, 0), as the calibration imports convert to (Metashape and
// COLMAP count from the first pixel's corner and subtract ½).

// The image centre, where a principal point starts when nothing gives one: the centre
// of a W-pixel row is (W − 1) / 2.
export function centredPrincipalPoint(width, height) {
  return { cx: (width - 1) / 2, cy: (height - 1) / 2 }
}

// The image's outer corners, clockwise from the top left: the frame runs from −½ to
// W − ½.
export function imageCorners(width, height) {
  return [
    [-0.5, -0.5],
    [width - 0.5, -0.5],
    [width - 0.5, height - 0.5],
    [-0.5, height - 0.5],
  ]
}
