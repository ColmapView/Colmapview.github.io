// Which self-calibration terms each camera group holds at its value in one bundle
// adjustment (bundle.rs `bundle_adjust_held` ▸ `hold_of_cam`). Pure.
//
// The solve frees one set of terms (`mode`, the refine string), shared by every group;
// a group holds some of them where:
//   - the Sensors table ticks them Fixed (`sensor.fixed`: focal, cx, cy, k1–k4, p1, p2,
//     b1, b2);
//   - Auto keeps its calibration (`keptSensorIds`: a sensor with a calibrated lens, in a
//     project where another sensor self-calibrates, runRecord.js resolveRefineIntrinsics);
//   - under the Auto schedule (`staged`), the group itself is too small for a term the
//     whole model has earned (selfCalSchedule.js gates, counted on the group's own
//     cameras and observations in this solve): a second camera with five photos does not
//     get k3 because the main one has two hundred;
//   - the group has fewer cameras in the solve than distortion needs (DISTORTION_IDENT
//     minCams): its lens terms are held, its focal stays free (one photo's focal is
//     still observed, its lens is not).
// With one group in the solve the schedule's own counts already are the group's, so only
// the Fixed ticks and the kept calibration apply: a single-camera project solves exactly
// as before.

import { HOLD_BIT, HOLD_LENS, refineModeMask } from './reconstruction.js'
import { stagedSelfCalTerms, DISTORTION_IDENT_DEFAULTS } from './selfCalSchedule.js'

// Sensors table ▸ Fixed field → hold bits.
const FIXED_BITS = {
  focal: HOLD_BIT.f,
  cx: HOLD_BIT.cx,
  cy: HOLD_BIT.cy,
  k1: HOLD_BIT.k1,
  k2: HOLD_BIT.k2,
  k3: HOLD_BIT.k3,
  k4: HOLD_BIT.k4,
  p1: HOLD_BIT.p1,
  p2: HOLD_BIT.p2,
  b1: HOLD_BIT.b1,
  b2: HOLD_BIT.b2,
}

// The refine bits as hold bits: cx and cy, p1 and p2 apart; b1 (refine 512) and b2
// (1024) on their own hold bits.
function refineAsHold(mask) {
  let h = mask & (HOLD_BIT.f | HOLD_BIT.k1 | HOLD_BIT.k2 | HOLD_BIT.k3 | HOLD_BIT.k4)
  if (mask & 2) h |= HOLD_BIT.cx | HOLD_BIT.cy
  if (mask & 256) h |= HOLD_BIT.p1 | HOLD_BIT.p2
  if (mask & 512) h |= HOLD_BIT.b1
  if (mask & 1024) h |= HOLD_BIT.b2
  return h
}

/** Hold bits for a sensor's Fixed ticks (`fixed`: field names). */
export function fixedHoldBits(fixed) {
  let h = 0
  for (const f of fixed ?? []) h |= FIXED_BITS[f] ?? 0
  return h
}

/**
 * → { holdOfCam: number[] | null, groups: [{ key, label, held: bits, why: [...] }] }
 *   uuidList      the solve's cameras, in order
 *   groupOf(u)    the camera's self-calibration group key (its sensor's)
 *   sensorOf(u)   { id, label, fixed } of the camera's sensor, or null
 *   obsCamIdx     per observation, its camera's index in uuidList (Uint32Array or array)
 *   mode          the refine string the solve frees ('none' ⇒ nothing to hold)
 *   staged        the Auto schedule is on (cfg.selfCalStaged)
 *   keptSensorIds sensors whose calibration Auto keeps (Set), or null
 */
export function selfCalHolds({ uuidList, groupOf, sensorOf, obsCamIdx, mode, staged = false, keptSensorIds = null }) {
  const modeBits = refineAsHold(refineModeMask(mode))
  if (!modeBits) return { holdOfCam: null, groups: [] }
  const groups = new Map()
  uuidList.forEach((u, ci) => {
    const key = groupOf(u)
    if (!groups.has(key)) groups.set(key, { key, sensor: sensorOf(u), cams: [], obs: 0 })
    groups.get(key).cams.push(ci)
  })
  const groupOfCam = uuidList.map((u) => groups.get(groupOf(u)))
  if (groups.size > 1 && obsCamIdx) for (const ci of obsCamIdx) groupOfCam[ci].obs++
  const out = []
  for (const g of groups.values()) {
    let held = 0
    const why = []
    const fixed = fixedHoldBits(g.sensor?.fixed) & modeBits
    if (fixed) {
      held |= fixed
      why.push('fixed')
    }
    if (g.sensor?.id != null && keptSensorIds?.has(g.sensor.id)) {
      held |= HOLD_LENS & modeBits
      why.push('calibrated')
    }
    if (groups.size > 1) {
      if (g.cams.length < DISTORTION_IDENT_DEFAULTS.minCams) {
        const lens = HOLD_LENS & ~HOLD_BIT.f & modeBits & ~held
        if (lens) {
          held |= lens
          why.push('few cameras')
        }
      } else if (staged) {
        const own = refineAsHold(
          refineModeMask(stagedSelfCalTerms({ nCams: g.cams.length, nObs: g.obs, lensTerms: 4, k3Settled: true })),
        )
        const gated = modeBits & ~own & ~held
        if (gated) {
          held |= gated
          why.push('gates')
        }
      }
    }
    g.held = held
    if (held) out.push({ key: g.key, label: g.sensor?.label ?? g.key, held, why, cameras: g.cams.length })
  }
  if (!out.length) return { holdOfCam: null, groups: [] }
  return { holdOfCam: groupOfCam.map((g) => g.held), groups: out }
}

// The held terms of `bits` as words, for the log ("focal, k1, k2").
export function holdTermNames(bits) {
  const names = []
  if (bits & HOLD_BIT.f) names.push('focal')
  if (bits & HOLD_BIT.cx && bits & HOLD_BIT.cy) names.push('principal point')
  else if (bits & HOLD_BIT.cx) names.push('cx')
  else if (bits & HOLD_BIT.cy) names.push('cy')
  for (const k of ['k1', 'k2', 'k3', 'k4']) if (bits & HOLD_BIT[k]) names.push(k)
  if (bits & HOLD_BIT.p1 && bits & HOLD_BIT.p2) names.push('p1, p2')
  else if (bits & HOLD_BIT.p1) names.push('p1')
  else if (bits & HOLD_BIT.p2) names.push('p2')
  for (const b of ['b1', 'b2']) if (bits & HOLD_BIT[b]) names.push(b)
  return names.join(', ')
}
