// Dependency-free English error renderer for vendored websfm-core.
// Formats upstream ICU subset ({name}, {name, number}, plural, select, selectordinal)
// using built-in Intl APIs without pulling in intl-messageformat.
import { isMsg, setErrorRenderer } from './src/core/i18n/msg.js'
import error from './src/core/i18n/en/error.js'
import matchFeatures from './src/core/i18n/en/matchFeatures.js'
import progress from './src/core/i18n/en/progress.js'
import sparse from './src/core/i18n/en/sparse.js'

const numberFmt = new Intl.NumberFormat('en')
const intFmt = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })
const pluralRules = new Intl.PluralRules('en')
const ordinalRules = new Intl.PluralRules('en', { type: 'ordinal' })
const listFmt = new Intl.ListFormat('en', { type: 'conjunction' })

const RICH_TAG_RE = /<\/?(?:strong|em|code|kbd)>/g

function flattenCatalog(tree, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(tree)) {
    const fullKey = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out[fullKey] = value
    else if (value && typeof value === 'object') flattenCatalog(value, fullKey, out)
  }
  return out
}

const CATALOG = flattenCatalog({
  error,
  matchFeatures,
  progress,
  sparse,
})

function findMatchingBrace(str, start) {
  let depth = 0
  for (let i = start; i < str.length; i++) {
    if (str[i] === "'") {
      if (str[i + 1] === "'") {
        i++
        continue
      }
      i++
      while (i < str.length && str[i] !== "'") i++
      continue
    }
    if (str[i] === '{') depth++
    else if (str[i] === '}') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

function parseOptions(body) {
  const options = {}
  let i = 0
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i])) i++
    if (i >= body.length) break
    let key = ''
    while (i < body.length && !/[\s{]/.test(body[i])) key += body[i++]
    while (i < body.length && /\s/.test(body[i])) i++
    if (body[i] !== '{') break
    const end = findMatchingBrace(body, i)
    if (end === -1) break
    options[key] = body.slice(i + 1, end)
    i = end + 1
  }
  return options
}

function formatParamValue(value) {
  if (isMsg(value)) return renderEnglish(value)
  if (Array.isArray(value)) return listFmt.format(value.map((item) => String(formatParamValue(item))))
  return value ?? ''
}

function formatIcu(template, params, hashValue = null) {
  let out = ''
  let i = 0
  while (i < template.length) {
    const ch = template[i]
    if (ch === '#') {
      out += hashValue != null ? numberFmt.format(hashValue) : '#'
      i++
      continue
    }
    if (ch === "'" && i + 1 < template.length) {
      if (template[i + 1] === "'") {
        out += "'"
        i += 2
        continue
      }
      if ('{}#'.includes(template[i + 1])) {
        i++
        while (i < template.length) {
          if (template[i] === "'") {
            if (template[i + 1] === "'") {
              out += "'"
              i += 2
              continue
            }
            i++
            break
          }
          out += template[i++]
        }
        continue
      }
    }
    if (ch !== '{') {
      out += ch
      i++
      continue
    }
    const end = findMatchingBrace(template, i)
    if (end === -1) {
      out += ch
      i++
      continue
    }
    const expr = template.slice(i + 1, end)
    i = end + 1
    const firstComma = expr.indexOf(',')
    if (firstComma === -1) {
      out += String(formatParamValue(params?.[expr.trim()]))
      continue
    }
    const name = expr.slice(0, firstComma).trim()
    const rest = expr.slice(firstComma + 1)
    const secondComma = rest.indexOf(',')
    const type = (secondComma === -1 ? rest : rest.slice(0, secondComma)).trim()
    const detail = secondComma === -1 ? '' : rest.slice(secondComma + 1).trim()
    const rawVal = params?.[name]

    if (type === 'number') {
      const num = Number(rawVal)
      if (!Number.isFinite(num)) {
        out += String(formatParamValue(rawVal))
      } else if (detail.includes('precision-integer')) {
        out += intFmt.format(num)
      } else {
        out += numberFmt.format(num)
      }
      continue
    }

    if (type === 'select') {
      const options = parseOptions(detail)
      const branch = options[String(rawVal)] ?? options.other ?? ''
      out += formatIcu(branch, params, hashValue)
      continue
    }

    if (type === 'plural' || type === 'selectordinal') {
      const num = Number(rawVal)
      const options = parseOptions(detail)
      const exactKey = `=${num}`
      const rule = type === 'selectordinal' ? ordinalRules : pluralRules
      const category = Number.isFinite(num) ? rule.select(num) : 'other'
      const branch = options[exactKey] ?? options[category] ?? options.other ?? ''
      out += formatIcu(branch, params, Number.isFinite(num) ? num : null)
      continue
    }

    out += String(formatParamValue(rawVal))
  }
  return out.replace(RICH_TAG_RE, '')
}

export function renderEnglish(message) {
  if (!isMsg(message)) return message ?? ''
  const template = CATALOG[message.key]
  if (template == null) return message.key
  return formatIcu(template, message.params)
}

export function installEnglishErrors() {
  setErrorRenderer(renderEnglish)
}

export { CATALOG }
