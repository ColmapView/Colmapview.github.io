// Guessing which column of a CSV/text file holds what, shared by the table imports
// (GCPs, camera poses, sensors, fiducial marks). Pure.

/**
 * The columns the header names: each cell goes to the first role whose pattern it
 * matches, and a role takes the first cell that matches it. → { role: index | null }
 * @param {Array} headerCells
 * @param {string[]} roles  in the order they are tried
 * @param {Object<string, RegExp>} patterns
 * @param {(cell) => string} [normalize]  what a cell is tested as (trimmed text by default)
 * @returns {Object<string, number | null>}
 */
export function headerColumns(headerCells, roles, patterns, normalize = (c) => String(c ?? '').trim()) {
  const mapping = Object.fromEntries(roles.map((r) => [r, null]))
  ;(headerCells ?? []).forEach((cell, i) => {
    const text = normalize(cell)
    for (const role of roles) {
      if (mapping[role] == null && patterns[role].test(text)) {
        mapping[role] = i
        break
      }
    }
  })
  return mapping
}

/**
 * Without a header to say: the i-th role of `order` takes column i, where that role has
 * no column yet and column i is free. Changes and returns `mapping`.
 */
export function fillByPosition(mapping, order, columnCount) {
  const used = new Set(Object.values(mapping).filter((v) => v != null))
  order.forEach((role, i) => {
    if (mapping[role] == null && i < columnCount && !used.has(i)) {
      mapping[role] = i
      used.add(i)
    }
  })
  return mapping
}
