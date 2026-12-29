import exifr from 'exifr'
import { filmScannerOf } from './scanners.js'
import { exifLonLat } from './gpsTag.js'
import { scoped } from '../i18n/msg.js'

const normalizedTag = (key) =>
  String(key)
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase()

// XMP properties are grouped under their namespace by exifr (for example
// `drone-dji.GimbalYawDegree`). Search those small nested objects by tag name so
// the normalised metadata does not depend on the namespace prefix a vendor chose.
function metadataValue(root, names) {
  for (const name of names) {
    const wanted = normalizedTag(name)
    const seen = new Set()
    function visit(value) {
      if (!value || typeof value !== 'object' || seen.has(value)) return null
      seen.add(value)
      for (const [key, child] of Object.entries(value)) {
        if (normalizedTag(key) === wanted) {
          const scalar = child && typeof child === 'object' && 'value' in child ? child.value : child
          if (scalar != null && scalar !== '') return scalar
        }
      }
      for (const child of Object.values(value)) {
        const found = visit(child)
        if (found != null) return found
      }
      return null
    }
    const found = visit(root)
    if (found != null) return found
  }
  return null
}

function scalarText(v) {
  if (v == null || v === '') return null
  const t = String(v).trim()
  return /^\d+$/.test(t) ? t : null
}

// A numeric tag as a number. EXIF gives numbers, but exifr hands an XMP rational back
// as its text ("1/120" for exif:ExposureTime, "153/1" for a focal length), and a few
// tags arrive as a one-element array. Null for anything that is not a finite number.
export function tagNumber(v) {
  if (v == null || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return tagNumber(/** @type {ArrayLike<any>} */ (v)[0])
  const t = String(v).trim()
  const frac = /^([-+]?\d*\.?\d+)\s*\/\s*([-+]?\d*\.?\d+)$/.exec(t)
  const n = frac ? Number(frac[1]) / Number(frac[2]) : t === '' ? NaN : Number(t)
  return Number.isFinite(n) ? n : null
}

function metadataNumber(root, names) {
  return tagNumber(metadataValue(root, names))
}

// A list of numbers from an XMP value: exifr gives an array, a typed array, one
// number, or a comma/space separated string ("0.0, 0.1, 0.2") depending on the tag.
function numberList(v) {
  if (v == null || v === '') return null
  const items =
    ArrayBuffer.isView(v) || Array.isArray(v)
      ? Array.from(/** @type {ArrayLike<number>} */ (v))
      : typeof v === 'number'
        ? [v]
        : String(v).split(/[\s,]+/)
  const out = items.filter((x) => x !== '' && x != null).map(Number)
  return out.length && out.every(Number.isFinite) ? out : null
}

const mean = (list) => (list?.length ? list.reduce((s, x) => s + x, 0) / list.length : null)

// One band image of a multispectral rig (MicaSense RedEdge/Altum, and cameras that
// write the same Pix4D camera XMP): which capture and band it is, the band's offset
// from the rig's reference band, and what the radiometric model needs (core/radiometry).
// Null for any other photo. Plain numbers only (see normalizeExifMetadata).
export function bandMetadata(e = {}) {
  const name = metadataValue(e, ['BandName'])
  const captureId = metadataValue(e, ['CaptureId', 'CaptureUUID'])
  if (name == null || captureId == null) return null
  const num = (names) => metadataNumber(e, names)
  const list = (names) => numberList(metadataValue(e, names))
  const thermal = /^lwir$/i.test(String(name).trim())
  const iso = num(['ISOSpeed', 'ISO'])
  // DLS 2 writes irradiance in its own units unless the scale is given (MicaSense
  // metadata.irradiance_scale_factor): 0.01 when it reports horizontal irradiance, 1
  // for DLS 1.
  const horizontal = num(['HorizontalIrradiance'])
  const scale = num(['IrradianceScaleToSIUnits']) ?? (horizontal != null ? 0.01 : 1)
  const irr = (names) => {
    const v = num(names)
    return v == null ? null : v * scale
  }
  const albedo = num(['Albedo'])
  const area = list(['ReflectArea'])
  const calibrationPicture = num(['CalibrationPicture'])
  const vignetteCenter = list(['VignettingCenter'])
  const vignettePoly = list(['VignettingPolynomial'])
  const vignettePoly2D = list(['VignettingPolynomial2D'])
  const vignetteExp2D = list(['VignettingPolynomial2DName'])
  return {
    name: String(name).trim(),
    index: num(['RigCameraIndex', 'BandIndex']),
    captureId: String(captureId),
    flightId: metadataValue(e, ['FlightId']) ?? null,
    wavelength: num(['CentralWavelength', 'CenterWavelength']),
    fwhm: num(['WavelengthFWHM', 'Bandwidth']),
    thermal,
    // The rig: this lens's rotation (degrees, MicaSense Rx·Ry·Rz order) and position
    // (mm) relative to the reference lens `rigRef`.
    rigRef: num(['RigRelativesReferenceRigCameraIndex']),
    rigRelatives: list(['RigRelatives']),
    rigTranslations: list(['RigTranslations']),
    // Radiometry: DN → radiance (core/radiometry/micasense.js).
    bits: num(['BitsPerSample']),
    blackLevel: mean(list(['BlackLevel'])),
    darkLevel: mean(list(['DarkRowValue'])),
    exposure: num(['ExposureTime']),
    gain: iso != null ? iso / 100 : null,
    radiometricCal: list(['RadiometricCalibration']),
    vignette:
      vignetteCenter?.length === 2 && vignettePoly?.length
        ? { center: vignetteCenter, poly: vignettePoly }
        : vignettePoly2D?.length && vignetteExp2D?.length === 2 * vignettePoly2D.length
          ? { poly2D: vignettePoly2D, exponents2D: vignetteExp2D }
          : null,
    irradiance: {
      spectral: irr(['SpectralIrradiance', 'Irradiance']),
      horizontal: horizontal == null ? null : horizontal * scale,
      direct: irr(['DirectIrradiance']),
      scattered: irr(['ScatteredIrradiance']),
      solarElevation: num(['SolarElevation']),
      solarAzimuth: num(['SolarAzimuth']),
    },
    // A calibration-panel capture the camera recognised: the panel's albedo in this
    // band and its corners in the image.
    panel:
      calibrationPicture === 2 && albedo != null
        ? {
            albedo,
            corners: area?.length === 8 ? [0, 2, 4, 6].map((i) => [area[i], area[i + 1]]) : null,
            serial: metadataValue(e, ['PanelSerial']) ?? null,
          }
        : null,
    firmware: metadataValue(e, ['Software', 'SwVersion']) ?? null,
  }
}

const deg = (value) => (value * Math.PI) / 180
const angle = (value) => (value * 180) / Math.PI

function opkFromMatrix(R) {
  const phi = Math.asin(Math.max(-1, Math.min(1, R[0][2])))
  if (Math.abs(Math.cos(phi)) < 1e-9) return null
  return {
    omega: angle(Math.atan2(-R[1][2], R[2][2])),
    phi: angle(phi),
    kappa: angle(Math.atan2(-R[0][1], R[0][0])),
  }
}

// DJI and compatible drone XMP describe the gimbal as yaw clockwise from north,
// pitch from the horizon (-90 = nadir), and roll around the viewing axis. Build
// the camera basis in local east/north/up, then recover the omega/phi/kappa of the
// photo → object rotation whose columns are that basis (footprint.js opkMatrix;
// 0/0/0 = nadir, image top north). This also handles oblique captures and avoids
// the common but destructive mistake of treating DJI -90 pitch as phi=-90.
export function droneYprToOpk(yawDeg, pitchDeg, rollDeg) {
  if (![yawDeg, pitchDeg, rollDeg].every(Number.isFinite)) return null
  const yaw = deg(yawDeg),
    tilt = deg(pitchDeg + 90),
    roll = deg(rollDeg)
  const heading = [Math.sin(yaw), Math.cos(yaw), 0]
  const right = [Math.cos(yaw), -Math.sin(yaw), 0]
  const photoZ = [-heading[0] * Math.sin(tilt), -heading[1] * Math.sin(tilt), Math.cos(tilt)]
  const photoY = [heading[0] * Math.cos(tilt), heading[1] * Math.cos(tilt), Math.sin(tilt)]
  const cr = Math.cos(roll),
    sr = Math.sin(roll)
  const photoX = right.map((v, i) => cr * v - sr * photoY[i])
  const rolledY = right.map((v, i) => sr * v + cr * photoY[i])
  return opkFromMatrix([0, 1, 2].map((i) => [photoX[i], rolledY[i], photoZ[i]]))
}

// The EXIF orientation tag as a number (exifr writes it in words unless asked not to).
const ORIENTATION_NUMBER = {
  'Horizontal (normal)': 1,
  'Mirror horizontal': 2,
  'Rotate 180': 3,
  'Mirror vertical': 4,
  'Mirror horizontal and rotate 270 CW': 5,
  'Rotate 90 CW': 6,
  'Mirror horizontal and rotate 90 CW': 7,
  'Rotate 270 CW': 8,
}
export const orientationNumber = (o) => (typeof o === 'number' ? o : (ORIENTATION_NUMBER[o] ?? 1))

// Omega/phi/kappa of the stored sensor frame in the decoded (displayed) photo's frame: a
// photo turned 90° clockwise to display (Orientation 6) has its x axis along the
// sensor's up, so kappa + 90°; 8: − 90°; 3: 180°. A mirrored orientation is no rotation,
// so its angles are left out (null).
export function opkForOrientation(opk, orientation) {
  if (!opk) return opk
  const o = orientationNumber(orientation)
  const turn = { 1: 0, 3: 180, 6: 90, 8: -90 }[o]
  if (turn == null) return null
  const k = ((((opk.kappa + turn + 180) % 360) + 360) % 360) - 180
  return { ...opk, kappa: k }
}

export function normalizeExifMetadata(e = {}, dims = null, fileSize = null) {
  const gps = exifLonLat({
    gpsLat: e.latitude ?? metadataNumber(e, ['GPSLatitude']),
    gpsLon: e.longitude ?? metadataNumber(e, ['GPSLongitude']),
  })
  const horizontalAccuracy = metadataNumber(e, ['GPSHPositioningError', 'HorizontalPositioningError', 'GPSXYAccuracy'])
  // Longitude/easting and latitude/northing standard deviations. DJI RTK XMP
  // uses RtkStdLon/RtkStdLat/RtkStdHgt; other vendors use the longer aliases.
  const accuracyX = metadataNumber(e, ['RtkStdLon', 'GPSLongitudeAccuracy', 'LongitudeAccuracy', 'PositionAccuracyX'])
  const accuracyY = metadataNumber(e, ['RtkStdLat', 'GPSLatitudeAccuracy', 'LatitudeAccuracy', 'PositionAccuracyY'])
  const accuracyZ = metadataNumber(e, [
    'RtkStdHgt',
    'RtkStdHeight',
    'GPSZAccuracy',
    'GPSVerticalAccuracy',
    'GPSAltitudeAccuracy',
    'VerticalPositioningError',
  ])

  // Explicit photogrammetric angles win. Otherwise consume the well-defined
  // DJI-style gimbal convention. FlightYaw/Pitch/Roll describe the airframe, not
  // necessarily the camera, so they are deliberately not used as camera priors.
  const explicitOmega = metadataNumber(e, ['CameraOmega', 'OmegaDegree'])
  const explicitPhi = metadataNumber(e, ['CameraPhi', 'PhiDegree'])
  const explicitKappa = metadataNumber(e, ['CameraKappa', 'KappaDegree'])
  const gimbalYaw = metadataNumber(e, ['GimbalYawDegree', 'GimbalYaw', 'GPSImgDirection'])
  const gimbalPitch = metadataNumber(e, ['GimbalPitchDegree', 'GimbalPitch'])
  const gimbalRoll = metadataNumber(e, ['GimbalRollDegree', 'GimbalRoll'])
  const explicitOpk = [explicitOmega, explicitPhi, explicitKappa].every(Number.isFinite)
    ? { omega: explicitOmega, phi: explicitPhi, kappa: explicitKappa }
    : null
  // The gimbal's angles describe the sensor as it stored the pixels; WebSfM decodes the
  // photo turned by its EXIF orientation, so the angles are turned with it.
  const opk = explicitOpk ?? opkForOrientation(droneYprToOpk(gimbalYaw, gimbalPitch, gimbalRoll), e.Orientation)

  // A film scan's tags may describe the scanner (core/io/scanners.js): its make and
  // model, its own exposure, ISO and the date of the scan. None of that is the photo,
  // so the camera fields stay empty and the scanner is kept apart as `scan`.
  const scanner = filmScannerOf(e.Make, e.Model)
  const camera = (v) => (scanner ? null : v)
  const scanDate = e.DateTimeOriginal ?? e.CreateDate ?? null

  return {
    width: dims?.width ?? null,
    height: dims?.height ?? null,
    make: camera(e.Make ?? null),
    model: camera(e.Model ?? null),
    lens: camera(e.LensModel ?? null),
    focalLength: camera(tagNumber(e.FocalLength)),
    focalLength35: camera(tagNumber(e.FocalLengthIn35mmFormat)),
    // Lets us derive the physical sensor width when the 35mm-equivalent focal is
    // absent: sensorWidth_mm = imageWidth_px / FocalPlaneXResolution × unit.
    focalPlaneXRes: camera(tagNumber(e.FocalPlaneXResolution)),
    focalPlaneResUnit: camera(e.FocalPlaneResolutionUnit ?? null),
    fNumber: camera(tagNumber(e.FNumber)),
    exposureTime: camera(tagNumber(e.ExposureTime)),
    iso: camera(tagNumber(e.ISO)),
    orientation: e.Orientation ?? null,
    dateTime: camera(scanDate),
    // The fraction of a second DateTimeOriginal leaves out ("45" = .45 s), where the
    // camera writes it: the rolling-shutter model takes the cameras' motion from the times.
    subSecTime: camera(scalarText(e.SubSecTimeOriginal ?? e.SubSecTime)),
    // The film scanner whose tags these were, and when it scanned: { device, date }.
    scan: scanner ? { device: scanner, date: scanDate } : null,
    // Colour channels (TIFF SamplesPerPixel; null when the file does not say): a
    // greyscale scan has one, a sign of film (core/sensors/filmGuess.js).
    channels: tagNumber(e.SamplesPerPixel) ?? null,
    // null without a usable fix (exifLonLat): a camera without one writes 0, 0.
    gpsLat: gps?.[1] ?? null,
    gpsLon: gps?.[0] ?? null,
    gpsAlt: e.GPSAltitude ?? metadataNumber(e, ['AbsoluteAltitude']) ?? null,
    // exifr hands this byte back as a 1-element Uint8Array view (see below).
    gpsAltRef: scalarTag(e.GPSAltitudeRef),
    gpsHorizontalAccuracy: horizontalAccuracy,
    gpsAccuracyX: accuracyX,
    gpsAccuracyY: accuracyY,
    gpsAccuracyZ: accuracyZ,
    // DJI RTK solution of this photo's epoch: 50 fixed, 34 float, 16 single, 0 none.
    gpsRtkFlag: metadataNumber(e, ['RtkFlag']),
    gpsDop: e.GPSDOP ?? null,
    gpsDirection: e.GPSImgDirection ?? null,
    gpsDirectionRef: e.GPSImgDirectionRef ?? null,
    cameraOmega: opk?.omega ?? null,
    cameraPhi: opk?.phi ?? null,
    cameraKappa: opk?.kappa ?? null,
    // Only accept accuracies already expressed on the OPK axes. Gimbal Y/P/R
    // uncertainties do not map axis-for-axis once the camera is oblique.
    cameraAccuracyOmega: metadataNumber(e, ['CameraOmegaAccuracy']),
    cameraAccuracyPhi: metadataNumber(e, ['CameraPhiAccuracy']),
    cameraAccuracyKappa: metadataNumber(e, ['CameraKappaAccuracy']),
    cameraOrientationSource: explicitOpk ? 'exif-opk' : opk ? 'xmp-gimbal' : null,
    band: bandMetadata(e),
    fileSize,
    // No `raw: e`. For a TIFF, exifr reads the WHOLE file into one buffer and returns
    // some tags (GPSAltitudeRef, OpcodeList3, …) as small typed-array views into it,
    // so keeping the parse result kept every imported original alive: ~23 MB per
    // MicaSense frame, 12.7 GB on a 538-image set, which the sparse memory preflight
    // then refused. Nothing read `raw`. Keep only plain values here.
  }
}

// A tag value as a plain scalar: exifr returns some single-value tags as typed-array
// views into the file buffer, which must not be retained.
function scalarTag(v) {
  if (v == null) return null
  if (ArrayBuffer.isView(v)) {
    const a = /** @type {ArrayLike<number>} */ (/** @type {unknown} */ (v))
    return a.length ? Number(a[0]) : null
  }
  return v
}

function loadDimensions(url) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => resolve(null)
    img.src = url
  })
}

const isTiffFile = (file) => /tiff/i.test(file?.type ?? '') || /\.tiff?$/i.test(file?.name ?? '')

// Fast check: returns true iff `bytes` is a JPEG whose header reaches SOS (0xFFDA) or
// EOI (0xFFD9) without any APP1 (0xFFE1: EXIF or XMP) segment.
function jpegHasNoApp1BeforeSos(bytes) {
  const len = bytes.byteLength
  if (len < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false
  let i = 2
  while (i + 1 < len) {
    if (bytes[i] !== 0xff) return false
    while (i < len && bytes[i] === 0xff) i += 1
    if (i >= len) return false
    const marker = bytes[i++]
    if (marker === 0xe1) return false
    if (marker === 0xda || marker === 0xd9) return true
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue
    if (i + 1 >= len) return false
    const segLen = (bytes[i] << 8) | bytes[i + 1]
    if (segLen < 2 || i + segLen > len) return false
    i += segLen
  }
  return false
}

/**
 * Parse EXIF + basic dimensions for an image file.
 * Returns a flat, normalized metadata object (null fields when absent).
 * `presetDims` skips the `<img>`-based probe (used for a TIFF whose `url` isn't
 * browser-decodable yet — the caller reads dimensions from the TIFF header
 * instead, which doesn't need to wait for the full transcode).
 */
export async function extractMetadata(file, url, presetDims = null) {
  if (presetDims && file instanceof Uint8Array && jpegHasNoApp1BeforeSos(file)) {
    return normalizeExifMetadata({}, presetDims, file.byteLength)
  }
  const [dims, exif] = await Promise.all([
    presetDims ? Promise.resolve(presetDims) : loadDimensions(url),
    // XMP carries drone gimbal attitude and vendor GNSS/RTK uncertainties; TIFF,
    // EXIF and GPS remain enabled by default and merge into the same output.
    // A TIFF is read whole: exifr's chunked reader of a File stops at the first chunks,
    // and a TIFF may keep its tags after the pixels (MicaSense writes its IFD at the end,
    // so the band, make, model and focal length all came back empty). Only plain values
    // are kept from the result (see normalizeExifMetadata).
    exifr.parse(file, { xmp: true, ...(isTiffFile(file) ? { chunked: false } : {}) }).catch(() => null),
  ])
  const e = exif || {}
  return normalizeExifMetadata(e, dims, file.size)
}

const round = (n, d = 1) => Number(n.toFixed(d))

// An exposure time as photographers write it ("1/120 s", "2 s"). A project saved before
// tagNumber held the XMP text ("1/120"), so the value is read the same way here; one
// that is still no number is shown as it was written, never as "1/NaN s".
export function formatExposure(t) {
  if (t == null || t === '') return null
  const s = tagNumber(t)
  if (s == null || s <= 0) return String(t)
  return s >= 1 ? `${round(s)} s` : `1/${Math.round(1 / s)} s`
}

// The metadata rows' values, as messages the dialog shows in the user's language.
const V = scoped('dialog.imageInfo.value')
function formatDate(d) {
  if (!d) return null
  const date = d instanceof Date ? d : new Date(d)
  return Number.isNaN(date.getTime()) ? String(d) : V('date', { d: date.getTime() })
}
const sizeMessage = (bytes) =>
  bytes == null
    ? null
    : bytes < 1024
      ? V('bytes', { n: bytes })
      : bytes < 1024 * 1024
        ? V('kb', { n: bytes / 1024 })
        : V('mb', { n: bytes / (1024 * 1024) })
function scanMessage(scan) {
  if (!scan) return null
  const date = formatDate(scan.date)
  return scan.device && date ? V('scan', { device: scan.device, date }) : (scan.device ?? date)
}

/**
 * Field definitions of the image information dialog; `label` is English, the dialog
 * shows dialog.imageInfo.field.<key>, and `format` returns a message or the tag's text.
 * `important: true` fields are highlighted in red when missing,
 * because they directly affect SfM reconstruction.
 */
export const FIELD_DEFS = [
  {
    key: 'dimensions',
    label: 'Dimensions',
    format: (m) => (m.width && m.height ? V('dims', { w: m.width, h: m.height }) : null),
  },
  { key: 'fileSize', label: 'File size', format: (m) => sizeMessage(m.fileSize) },
  { key: 'make', label: 'Make', format: (m) => m.make },
  { key: 'model', label: 'Camera', format: (m) => m.model },
  { key: 'lens', label: 'Lens', format: (m) => m.lens },
  {
    key: 'focalLength',
    label: 'Focal length',
    important: true,
    format: (m) => (m.focalLength != null ? V('mm', { n: m.focalLength }) : null),
  },
  {
    key: 'focalLength35',
    label: 'Focal (35mm eq.)',
    format: (m) => (m.focalLength35 != null ? V('mm', { n: Number(m.focalLength35) }) : null),
  },
  { key: 'fNumber', label: 'Aperture', format: (m) => (m.fNumber != null ? `f/${round(m.fNumber)}` : null) },
  { key: 'exposureTime', label: 'Exposure', format: (m) => formatExposure(m.exposureTime) },
  { key: 'iso', label: 'ISO', format: (m) => m.iso },
  { key: 'orientation', label: 'Orientation', format: (m) => m.orientation },
  { key: 'dateTime', label: 'Taken', format: (m) => formatDate(m.dateTime) },
  // A film scan's own tags: the scanner and the day of the scan, not the photo's.
  {
    key: 'scan',
    label: 'Scanned with',
    format: (m) => scanMessage(m.scan),
  },
  // A frame extracted by Import ▸ Video: which video, and where in it.
  {
    key: 'video',
    label: 'Video frame',
    format: (m) => (m.videoSource ? V('video', { source: m.videoSource, t: Number(m.videoTime ?? 0) }) : null),
  },
  {
    key: 'gps',
    label: 'GPS',
    important: true,
    format: (m) => (m.gpsLat != null && m.gpsLon != null ? `${m.gpsLat.toFixed(6)}, ${m.gpsLon.toFixed(6)}` : null),
  },
]
