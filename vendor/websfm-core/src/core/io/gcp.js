// Ground Control Point file parsing.
//
// GCP files are loosely-structured delimited text. A row carries a point name +
// its absolute position, and optionally an image observation (image name + pixel
// x/y). Multiple rows sharing a name describe one GCP seen in several images, so
// they collapse into a single GCP with a list of observations.
//
// This module is CRS-agnostic: it returns numbers in the file's own coordinates.
// The caller transforms them from the chosen source CRS into the project CRS.

import { IMAGE_COLUMN } from './nameMatch.js'
import { headerColumns } from './columnGuess.js'

const DELIMITERS = [
  { id: 'tab', char: '\t', label: 'Tab' },
  { id: 'comma', char: ',', label: 'Comma' },
  { id: 'semicolon', char: ';', label: 'Semicolon' },
  { id: 'space', char: ' ', label: 'Whitespace' },
]

export const DELIMITER_OPTIONS = DELIMITERS

// Elevation presence is about nullability, not truthiness: zero is a legitimate
// sea-level measurement and must never be treated as an empty placeholder.
export function hasGcpElevation(gcp) {
  return gcp?.z != null
}

// THE ground-control gate. Every place that lets a point constrain the solve —
// the georeference fit, its leave-one-control-out prediction, the GCP-anchored
// bundle adjust and the worker marshalling that feeds it — must ask this, and
// must not re-derive the rule from "has finite coordinates" or "is not a check".
//
// Why that matters (D4): a marker is a scale-bar endpoint with image marks and no
// surveyed position. Null coordinates are useful *representation*, not a safety
// boundary — a migrated, imported or accidentally edited marker with finite
// numbers on it would otherwise silently become ground control. The role is the
// boundary; the coordinates are only a necessary extra.
//
// `precision` is the caller's covariance check (core/gcpAccuracy.js
// `precisionFromGcp`); it lives there because it needs the accuracy model, so it
// is injected rather than imported (this module stays a leaf).
/**
 * @param {*} gcp
 * @param {{ precision?: (gcp: *) => * }} [opts]
 */
export function isGroundControl(gcp, { precision = () => true } = {}) {
  if (!gcp || gcp.enabled === false) return false
  if (normalizeGcpRole(gcp.role) !== 'control') return false
  if (!Number.isFinite(gcp.x) || !Number.isFinite(gcp.y) || !Number.isFinite(gcp.z)) return false
  return precision(gcp) != null && precision(gcp) !== false
}

const isComment = (l) => l.trimStart().startsWith('#')

// The cells of a row without the empty ones a trailing delimiter leaves.
function cellCount(line, delimId) {
  const cells = splitRow(line, delimId)
  let n = cells.length
  while (n > 0 && cells[n - 1] === '') n--
  return n
}

const NUMERIC = /^[+-]?(\d+[.,]?\d*|[.,]\d+)([eE][+-]?\d+)?$/

// A comment line that is the header of the data under it: Agisoft / GeoScan camera
// files write `# file<TAB>WGS84_lat …`, Metashape reference CSVs `#Label,X/Easting,…`.
// It must sit right above the first data row, name its columns in words, and have as
// many cells as that row (whitespace) or no more, and at least half as many (a
// delimiter, whose rows may carry empty trailing cells); and that row must hold a
// number, so it is data and not a header of its own.
function commentHeader(comment, firstRow) {
  const text = comment.trimStart().slice(1).trim()
  const delimId = sniffDelimiter(firstRow, { headerFree: true })
  const n = cellCount(text, delimId),
    m = cellCount(firstRow, delimId)
  if (n < 2 || (delimId === 'space' ? n !== m : n > m || n * 2 < m)) return null
  const head = splitRow(text, delimId),
    row = splitRow(firstRow, delimId)
  if (!head.some((c) => /\p{L}/u.test(c)) || head.every((c) => NUMERIC.test(c))) return null
  if (!row.some((c) => NUMERIC.test(c))) return null
  return text
}

// Blank lines and comments (#) dropped, except a comment that is the header of the
// data under it (commentHeader), which comes back without its '#'.
function contentLines(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trimEnd())
  const out = []
  let prev = ''
  for (const l of lines) {
    if (!l.trim()) {
      prev = ''
      continue
    }
    if (isComment(l)) {
      prev = out.length ? '' : l
      continue
    }
    if (!out.length && prev) {
      const head = commentHeader(prev, l)
      if (head) out.push(head)
    }
    out.push(l)
  }
  return out
}

/**
 * A number cell as people write them: '512345.12', and with a decimal comma
 * ('512345,12') where the file's delimiter is not the comma (a cell of a comma-separated
 * file holds no comma). NaN for an empty or non-numeric cell.
 * @param {*} cell
 */
export function cellNumber(cell) {
  if (cell == null || cell === '') return NaN
  // The fast path first: XYZ clouds parse millions of cells.
  const v = Number(cell)
  if (Number.isFinite(v)) return v !== 0 || String(cell).trim() !== '' ? v : NaN
  const s = String(cell).trim()
  if (/^[+-]?\d*,\d+([eE][+-]?\d+)?$/.test(s)) return Number(s.replace(',', '.'))
  return NaN
}

// One content line → trimmed cells (exported for the streaming XYZ reader, which
// applies the same rule line by line).
export function splitRow(line, delimId) {
  if (delimId === 'space') return line.trim().split(/\s+/)
  const char = DELIMITERS.find((d) => d.id === delimId)?.char ?? ','
  return line.split(char).map((c) => c.trim())
}

const SNIFF_LINES = 20
// Ties go to the earlier one. The semicolon before the comma: a semicolon file's
// numbers may carry decimal commas (never more commas than semicolons), a comma
// file's cells hold no semicolon. Whitespace last and only when no other splits the
// lines alike, as names and headers hold spaces ("Point ID", "2019.08.06 09:26:06").
const SNIFF_ORDER = ['tab', 'semicolon', 'comma', 'space']

// The number of cells most of `lines` split into with `id` (a header or a last line
// may differ), or 0 when they do not agree.
function steadyCount(lines, id) {
  const counts = new Map()
  for (const l of lines) {
    const n = cellCount(l, id)
    counts.set(n, (counts.get(n) ?? 0) + 1)
  }
  const [mode, seen] = [...counts].reduce((a, b) => (b[1] > a[1] || (b[1] === a[1] && b[0] > a[0]) ? b : a))
  return mode >= 2 && seen * 10 >= lines.length * 6 ? mode : 0
}

// The delimiter of a file: of tab, semicolon and comma, the one that splits most of its
// first lines into the same, largest number (≥ 2) of cells; whitespace when none does;
// else the one that splits the first line into the most. `headerFree` scores the
// lines as they are, for commentHeader.
export function sniffDelimiter(text, { headerFree = false } = {}) {
  const lines = (headerFree ? text.split(/\r?\n/).filter((l) => l.trim() && !isComment(l)) : contentLines(text)).slice(
    0,
    SNIFF_LINES,
  )
  if (!lines.length) return 'comma'
  let steady = null,
    steadyN = 0
  for (const id of SNIFF_ORDER) {
    const n = steadyCount(lines, id)
    if (n > steadyN && (id !== 'space' || !steady)) {
      steady = id
      steadyN = n
    }
  }
  if (steady) return steady
  let best = 'comma',
    bestCount = 0
  for (const id of SNIFF_ORDER) {
    const n = splitRow(lines[0], id).length
    if (n > bestCount) {
      bestCount = n
      best = id
    }
  }
  return best
}

// Parse into a rectangular grid of trimmed string cells.
export function parseRows(text, delimId) {
  return contentLines(text).map((l) => splitRow(l, delimId))
}

// ── Column-role guessing ──────────────────────────────────────────────────────

// A suffix naming a coordinate's frame (`x_map`, `utm_x`): a ground coordinate.
const FRAME = '(map|world|ground|geo|proj|utm|crs)'
const ACC = '(acc|accuracy|sigma|std|sd)'
const GROUND_X = new RegExp(`^(easting|east|(x|e)_?${FRAME}|${FRAME}_?(x|e))$`, 'i')
const GROUND_Y = new RegExp(`^(northing|north|(y|n)_?${FRAME}|${FRAME}_?(y|n))$`, 'i')
const LON = /^(lon|long|lng|longitude)$/i
const LAT = /^(lat|latitude)$/i
const PLAIN_X = /^(x|e)$/i
const PLAIN_Y = /^(y|n)$/i

const PATTERNS = {
  name: /^(name|id|label|gcp|point|pt|(gcp|point|pt|marker|target)_?(name|id|label))$/i,
  z: /^(z|elev|elevation|alt|altitude|height|h|z_?(map|world|ground|geo|proj|utm|crs))$/i,
  image: IMAGE_COLUMN,
  px: /^(px|pixelx|pixel_x|imx|u|col|column|x_?(px|pix|pixel|img|image))$/i,
  py: /^(py|pixely|pixel_y|imy|v|row|line|y_?(px|pix|pixel|img|image))$/i,
  role: /^(role|type|usage|pointtype|point_type)$/i,
  accuracyX: new RegExp(
    `^(accuracyx|accuracy_x|accx|acc_x|sigmax|sigma_x|stdx|std_x|(x|e|east|easting|lon|longitude)(_?${FRAME})?_?${ACC})$`,
    'i',
  ),
  accuracyY: new RegExp(
    `^(accuracyy|accuracy_y|accy|acc_y|sigmay|sigma_y|stdy|std_y|(y|n|north|northing|lat|latitude)(_?${FRAME})?_?${ACC})$`,
    'i',
  ),
  accuracyZ: new RegExp(
    `^(accuracyz|accuracy_z|accz|acc_z|sigmaz|sigma_z|stdz|std_z|(z|elev|elevation|alt|altitude|height|h)(_?${FRAME})?_?${ACC})$`,
    'i',
  ),
  accuracyXY: /^(accuracyxy|accuracy_xy|horizontalaccuracy|horizontal_accuracy|hrms|cep|cep95|sigmah|sigma_h)$/i,
  accuracyImgX: /^(accuracyimgx|accuracy_img_x|imgaccx|img_acc_x|sigmau|sigma_u|pixelaccuracyx|pixel_accuracy_x)$/i,
  accuracyImgY: /^(accuracyimgy|accuracy_img_y|imgaccy|img_acc_y|sigmav|sigma_v|pixelaccuracyy|pixel_accuracy_y)$/i,
  correlationXY: /^(correlationxy|correlation_xy|corrxy|corr_xy|rhoxy|rho_xy)$/i,
  correlationXZ: /^(correlationxz|correlation_xz|corrxz|corr_xz|rhoxz|rho_xz)$/i,
  correlationYZ: /^(correlationyz|correlation_yz|corryz|corr_yz|rhoyz|rho_yz)$/i,
}

// Matched by name in this order; x / y are decided afterwards (see guessMapping).
const ROLES = [
  'name',
  'z',
  'image',
  'px',
  'py',
  'role',
  'accuracyX',
  'accuracyY',
  'accuracyZ',
  'accuracyXY',
  'accuracyImgX',
  'accuracyImgY',
  'correlationXY',
  'correlationXZ',
  'correlationYZ',
]

// Returns { name, x, y, z, image, px, py, … } mapping each role to a column index
// (or null). With a header, by header text; only a file whose header names nothing
// we know (or that has none) falls back to position — name, x, y, z, the common
// layout. Once any column is recognised, an unknown one stays unassigned rather
// than becoming a coordinate because of where it sits.
//
// The ground position is chosen among the pairs a file may carry side by side:
// longitude/latitude first (their CRS is certain, so the dialog can preselect
// WGS 84), then a projected pair (`easting`, `x_map`), then a bare `x` / `y`. Next
// to an image column with no other pixel columns, a bare `x` / `y` is the point's
// pixel position in that image — when the file has another ground pair, or no
// height (a list of image observations).
export function guessMapping(headerCells, columnCount, hasHeader, { positional = true } = {}) {
  // x and y are found as pairs below (longitude/latitude, easting/northing, plain x/y).
  /** @type {Record<string, number | null>} */
  const mapping = { x: null, y: null, ...headerColumns(hasHeader ? headerCells : [], ROLES, PATTERNS) }

  if (hasHeader) {
    const cells = headerCells.map((c) => String(c ?? '').trim())
    const used = new Set(Object.values(mapping).filter((v) => v != null))
    const find = (re) => {
      const i = cells.findIndex((c, j) => !used.has(j) && re.test(c))
      return i === -1 ? null : i
    }
    const pair = (reX, reY) => {
      const x = find(reX),
        y = find(reY)
      return x != null && y != null ? [x, y] : null
    }
    const geo = pair(LON, LAT),
      projected = pair(GROUND_X, GROUND_Y),
      plain = pair(PLAIN_X, PLAIN_Y)
    const plainArePixels =
      plain &&
      mapping.image != null &&
      mapping.px == null &&
      mapping.py == null &&
      (geo || projected || mapping.z == null)
    const ground = geo ?? projected ?? (plainArePixels ? null : plain)
    if (ground) [mapping.x, mapping.y] = ground
    if (plainArePixels) [mapping.px, mapping.py] = plain
    if (!positional || Object.values(mapping).some((v) => v != null)) return mapping
  }

  if (!positional) return mapping

  if (columnCount > 0) mapping.name = 0
  if (columnCount > 1) mapping.x = 1
  if (columnCount > 2) mapping.y = 2
  if (columnCount > 3) mapping.z = 3
  // Image observation columns only by header (don't guess positionally — risky).
  return mapping
}

// The source CRS the mapped position columns name: longitude/latitude headers mean
// WGS 84 degrees. Null when the headers do not say.
export function guessGcpCrs(headerCells, mapping) {
  const head = (role) => String(headerCells?.[mapping?.[role]] ?? '').trim()
  return LON.test(head('x')) && LAT.test(head('y')) ? 'EPSG:4326' : null
}

// Three roles, and the difference between them is a *constraint* boundary, not a
// label:
//   control — surveyed coordinates that constrain georeferencing / anchored BA
//   check   — surveyed coordinates deliberately withheld from the fit
//   marker  — image observations and NO surveyed coordinates: a scale-bar
//             endpoint. It must never reach a ground constraint, and that is
//             enforced by `role === 'control'` at every gate, never by "its
//             coordinates happen to be null".
// So this must ROUND-TRIP 'marker': collapsing an unknown value to 'control'
// would reload a marker from disk as a control point at whatever coordinates the
// table happens to hold.
export function normalizeGcpRole(value) {
  const s = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '')
  if (['check', 'checkpoint', 'checkpt', 'validation'].includes(s)) return 'check'
  if (['marker', 'scalemarker', 'scalebar'].includes(s)) return 'marker'
  return 'control'
}

// ── Build GCP objects ─────────────────────────────────────────────────────────

function num(cell) {
  const v = cellNumber(cell)
  return Number.isFinite(v) ? v : null
}

function positiveNum(cell) {
  const value = num(cell)
  return value != null && value > 0 ? value : null
}

function correlationNum(cell) {
  const value = num(cell)
  return value != null && value > -1 && value < 1 ? value : null
}

// Build GCPs (in the file's own coordinates) from data rows + a role mapping.
// Rows sharing a name merge; the first row with coordinates sets the position,
// any row with image+pixel columns contributes an observation.
// Returns { gcps, skipped }.
export function buildGcps(dataRows, mapping) {
  const byName = new Map()
  let skipped = 0

  for (const row of dataRows) {
    const name = mapping.name != null ? row[mapping.name]?.trim() : ''
    if (!name) {
      skipped++
      continue
    }

    let g = byName.get(name)
    if (!g) {
      g = {
        name,
        role: 'control',
        x: null,
        y: null,
        z: null,
        accuracyX: null,
        accuracyY: null,
        accuracyZ: null,
        observations: [],
        correlationXY: null,
        correlationXZ: null,
        correlationYZ: null,
      }
      byName.set(name, g)
    }

    const x = mapping.x != null ? num(row[mapping.x]) : null
    const y = mapping.y != null ? num(row[mapping.y]) : null
    const z = mapping.z != null ? num(row[mapping.z]) : null
    const accuracyX = mapping.accuracyX != null ? positiveNum(row[mapping.accuracyX]) : null
    const accuracyY = mapping.accuracyY != null ? positiveNum(row[mapping.accuracyY]) : null
    const accuracyZ = mapping.accuracyZ != null ? positiveNum(row[mapping.accuracyZ]) : null
    const accuracyXY = mapping.accuracyXY != null ? positiveNum(row[mapping.accuracyXY]) : null
    const correlationXY = mapping.correlationXY != null ? correlationNum(row[mapping.correlationXY]) : null
    const correlationXZ = mapping.correlationXZ != null ? correlationNum(row[mapping.correlationXZ]) : null
    const correlationYZ = mapping.correlationYZ != null ? correlationNum(row[mapping.correlationYZ]) : null
    const role = mapping.role != null ? normalizeGcpRole(row[mapping.role]) : 'control'
    if (g.x == null && x != null) g.x = x
    if (g.y == null && y != null) g.y = y
    if (g.z == null && z != null) g.z = z
    if (g.accuracyX == null && (accuracyX ?? accuracyXY) != null) g.accuracyX = accuracyX ?? accuracyXY
    if (g.accuracyY == null && (accuracyY ?? accuracyXY) != null) g.accuracyY = accuracyY ?? accuracyXY
    if (g.accuracyZ == null && accuracyZ != null) g.accuracyZ = accuracyZ
    if (g.correlationXY == null && correlationXY != null) g.correlationXY = correlationXY
    if (g.correlationXZ == null && correlationXZ != null) g.correlationXZ = correlationXZ
    if (g.correlationYZ == null && correlationYZ != null) g.correlationYZ = correlationYZ
    // A repeated point may have one role value per observation row. Check wins so
    // a mixed/partially-filled file can never accidentally use a checkpoint as control.
    // A non-control role wins so one 'check'/'marker' row is not diluted by the
    // plain rows around it; 'check' outranks 'marker' because it makes the
    // stronger claim (surveyed coordinates deliberately held back from the fit).
    if (role !== 'control' && (g.role === 'control' || role === 'check')) g.role = role

    if (mapping.image != null && mapping.px != null && mapping.py != null) {
      const imageName = row[mapping.image]?.trim()
      const px = num(row[mapping.px])
      const py = num(row[mapping.py])
      if (imageName && px != null && py != null) {
        g.observations.push({
          imageName,
          px,
          py,
          accuracyX: mapping.accuracyImgX != null ? positiveNum(row[mapping.accuracyImgX]) : null,
          accuracyY: mapping.accuracyImgY != null ? positiveNum(row[mapping.accuracyImgY]) : null,
        })
      }
    }
  }

  // Controls/checks require surveyed X/Y. Markers deliberately do not: their image
  // observations are scale-bar endpoints, and forcing coordinates here made the
  // advertised `marker` CSV role impossible to import.
  const gcps = []
  const noGround = mapping.x == null || mapping.y == null
  for (const g of byName.values()) {
    if (g.role === 'marker') {
      if (!g.observations.length) {
        skipped++
        continue
      }
      g.x = null
      g.y = null
      g.z = null
      g.accuracyX = null
      g.accuracyY = null
      g.accuracyZ = null
      g.correlationXY = null
      g.correlationXZ = null
      g.correlationYZ = null
      gcps.push(g)
      continue
    }
    // A file with no ground columns at all is a list of image observations: keep
    // each point (x/y null) for the store to join to an existing point of that name
    // or to add as a marker. With ground columns, a row lacking them is skipped.
    if (g.x == null || g.y == null) {
      if (!noGround || !g.observations.length) {
        skipped++
        continue
      }
    }
    gcps.push(g)
  }
  return { gcps, skipped }
}
