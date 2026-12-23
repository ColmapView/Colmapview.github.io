// Minimal local shim replacing upstream src/core/products/tiles3d.js inside vendored websfm-core.
// Keeps geodeticToEcef for localFrame.js without pulling in lod/streamed, cloudEdit, voxelAccumulator, or knn.
import { WGS84_A, WGS84_E2 } from '../constants.js'

export function geodeticToEcef(lonDeg, latDeg, h = 0) {
  const lon = (lonDeg * Math.PI) / 180
  const lat = (latDeg * Math.PI) / 180
  const sinLat = Math.sin(lat),
    cosLat = Math.cos(lat)
  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat)
  return [(N + h) * cosLat * Math.cos(lon), (N + h) * cosLat * Math.sin(lon), (N * (1 - WGS84_E2) + h) * sinLat]
}
