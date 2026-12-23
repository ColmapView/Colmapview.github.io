// A photo's EXIF GPS position, as every reader of it takes it. Pure.

const finite = (v) => v != null && v !== '' && Number.isFinite(Number(v))

// [lon, lat] in degrees from `meta.gpsLat` / `meta.gpsLon`, or null when the photo has
// no usable position: a tag missing, not a number or out of range, or both exactly 0,
// which a camera without a fix writes. (A real photo there stands in the open sea off
// West Africa.) Projects saved before import dropped 0, 0 still hold it, so a reader
// asks here rather than testing the tags itself.
export function exifLonLat(meta) {
  if (!meta || !finite(meta.gpsLat) || !finite(meta.gpsLon)) return null
  const lat = Number(meta.gpsLat),
    lon = Number(meta.gpsLon)
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null
  if (lat === 0 && lon === 0) return null
  return [lon, lat]
}

export const hasExifGps = (meta) => exifLonLat(meta) != null
