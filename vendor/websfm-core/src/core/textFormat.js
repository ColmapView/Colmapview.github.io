// Pure text helpers for user-facing strings (log lines, hints, report copy).
//
// Lives in core/ rather than utils/ for one reason: core modules must be able to
// call it. `core/**` imports nothing from `utils/**` by design, and most of the
// counted strings in this app are produced inside core (SfM, dense, io) — a
// helper in utils/ would have forced every core call site to keep its own copy,
// which is the duplication it exists to remove.

/**
 * A count and its noun, in agreement.
 *   pluralize(1, 'camera position') → "1 camera position"
 *   pluralize(2, 'camera position') → "2 camera positions"
 *   pluralize(3, 'entry', 'entries') → "3 entries"
 *
 * Log lines are read by users, and "1 position(s)" is the tell that nobody looked
 * at the output. Pass an explicit plural for irregular nouns.
 *
 * @param {number} n
 * @param {string} singular
 * @param {string} [pluralForm] defaults to `${singular}s`
 */
export function pluralize(n, singular, pluralForm = `${singular}s`) {
  return `${n} ${n === 1 ? singular : pluralForm}`
}

/**
 * The text with its first letter in capitals, for a log line that leads with a label
 * kept lower case elsewhere (a bundle adjustment's stage name in the run record).
 *
 * @param {string} text
 */
export function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text
}

/**
 * The noun alone, agreeing with a count that is rendered separately — for the
 * "7/12 pairs" shape, where the number is a ratio rather than the count itself.
 *   `${a}/${b} ${nounFor(b, 'pair')}`
 */
export function nounFor(n, singular, pluralForm = `${singular}s`) {
  return n === 1 ? singular : pluralForm
}

/** An English ordinal: 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 22nd, 103rd. */
export function ordinal(n) {
  const h = n % 100,
    t = n % 10
  return `${n}${h >= 11 && h <= 13 ? 'th' : t === 1 ? 'st' : t === 2 ? 'nd' : t === 3 ? 'rd' : 'th'}`
}

/**
 * A GCP coordinate, compact: two decimals for projected values (1,000 and up: metres
 * or feet), six for small ones (degrees in a geographic CRS). '—' when there is none.
 */
export function fmtCoord(v) {
  if (v == null || Number.isNaN(v)) return '—'
  return Math.abs(v) >= 1000 ? v.toFixed(2) : v.toFixed(6)
}
