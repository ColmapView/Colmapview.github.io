// Minimal local shim replacing upstream src/core/crs.js inside vendored websfm-core.
// Avoids bundling proj4, epsg-index, and geotiff while keeping EPSG:4326 <-> local
// metric tangent-plane conversions accurate for GPS-assisted preselect and camera priors.

const WGS84_A = 6378137.0
const WGS84_F = 1 / 298.257223563
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F
const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI
const LOCAL_AEQD_RE = /^LOCAL:aeqd:([-+]?\d+(?:\.\d+)?):([-+]?\d+(?:\.\d+)?)$/i

function normalizeCode(crs) {
  if (crs == null) return ''
  const raw = typeof crs === 'string' ? crs : typeof crs.code === 'string' ? crs.code : ''
  return raw.trim()
}

function isLocalOrEmpty(code) {
  return !code || code.toLowerCase() === 'local'
}

function parseLocalAeqd(code) {
  const match = LOCAL_AEQD_RE.exec(code)
  if (!match) return null
  const lon0 = Number(match[1])
  const lat0 = Number(match[2])
  if (!Number.isFinite(lon0) || !Number.isFinite(lat0)) return null
  return { lon0, lat0 }
}

function tangentScales(lat0Deg) {
  const phi = lat0Deg * DEG_TO_RAD
  const sinPhi = Math.sin(phi)
  const cosPhi = Math.cos(phi)
  const denom = 1 - WGS84_E2 * sinPhi * sinPhi
  const sqrtDenom = Math.sqrt(denom)
  const meridional = (WGS84_A * (1 - WGS84_E2)) / (denom * sqrtDenom)
  const primeVertical = WGS84_A / sqrtDenom
  return {
    metersPerRadLon: primeVertical * Math.max(Math.abs(cosPhi), 1e-12),
    metersPerRadLat: meridional,
  }
}

export function isGeographic(crs) {
  const code = normalizeCode(crs).toUpperCase()
  return code === 'EPSG:4326' || code === 'WGS84'
}

export function metresPerCrsUnit(crs) {
  if (isGeographic(crs)) return null
  const code = normalizeCode(crs)
  if (isLocalOrEmpty(code) || parseLocalAeqd(code)) return 1
  throw new Error(
    `Unsupported CRS "${code}" in vendored websfm-core (only local/metric frames and EPSG:4326 are supported without proj4).`,
  )
}

export function localMetricFrame(lon, lat) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    throw new Error(`Invalid origin for localMetricFrame: (${lon}, ${lat})`)
  }
  return `LOCAL:aeqd:${lon.toFixed(5)}:${lat.toFixed(5)}`
}

export function transform(coord, from, to) {
  const fromCode = normalizeCode(from)
  const toCode = normalizeCode(to)

  if (
    fromCode.toUpperCase() === toCode.toUpperCase() ||
    (isLocalOrEmpty(fromCode) && isLocalOrEmpty(toCode)) ||
    (isGeographic(fromCode) && isGeographic(toCode))
  ) {
    return coord.slice()
  }

  const fromLocal = parseLocalAeqd(fromCode)
  const toLocal = parseLocalAeqd(toCode)

  if (isGeographic(fromCode) && toLocal) {
    const { metersPerRadLon, metersPerRadLat } = tangentScales(toLocal.lat0)
    const rawDLon = coord[0] - toLocal.lon0
    const dLon = ((((rawDLon + 180) % 360) + 360) % 360) - 180
    const dLat = coord[1] - toLocal.lat0
    const x = dLon * DEG_TO_RAD * metersPerRadLon
    const y = dLat * DEG_TO_RAD * metersPerRadLat
    return coord.length > 2 ? [x, y, coord[2]] : [x, y]
  }

  if (fromLocal && isGeographic(toCode)) {
    const { metersPerRadLon, metersPerRadLat } = tangentScales(fromLocal.lat0)
    const rawLon = fromLocal.lon0 + (coord[0] / metersPerRadLon) * RAD_TO_DEG
    const lon = ((((rawLon + 180) % 360) + 360) % 360) - 180
    const rawLat = fromLocal.lat0 + (coord[1] / metersPerRadLat) * RAD_TO_DEG
    const lat = Math.max(-90, Math.min(90, rawLat))
    return coord.length > 2 ? [lon, lat, coord[2]] : [lon, lat]
  }

  if (fromLocal && toLocal) {
    const wgs84 = transform(coord, fromCode, 'EPSG:4326')
    return transform(wgs84, 'EPSG:4326', toCode)
  }

  throw new Error(
    `Unsupported CRS transform ("${fromCode || 'local'}" -> "${toCode || 'local'}") in vendored websfm-core (no proj4 bundled).`,
  )
}
