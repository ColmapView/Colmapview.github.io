// GPU Sort Shaders
// =================
// All WGSL shader sources embedded as string constants.
// This avoids bundler-specific ?raw imports and works with plain tsc.
// ---- Radix Sort Shaders ----
export const radixHistogramSource = /* wgsl */ `
// Radix Sort - Histogram Pass
// ============================
// Part 1 of 3-stage radix sort (histogram -> scan -> scatter)
//
// Purpose: Count occurrences of each 8-bit digit (0-255) within each workgroup's
// portion of the data. These local histograms are later combined by the scan pass.
//
// Algorithm:
// 1. Each workgroup processes a contiguous chunk of elements
// 2. Threads collaboratively count digits using shared memory atomics
// 3. Final histogram is written to global memory (256 counts per workgroup)
//
// Performance: O(n/numWorkgroups) per workgroup, highly parallel

struct Uniforms {
    count: u32,
    shift: u32,      // Bit shift for current pass (0, 8, 16, 24)
    numWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depths: array<u32>;
@group(0) @binding(1) var<storage, read_write> histograms: array<u32>;  // 256 * numWorkgroups
@group(0) @binding(2) var<uniform> uniforms: Uniforms;

var<workgroup> localHistogram: array<atomic<u32>, 256>;

@compute
@workgroup_size(256)
fn main(
    @builtin(global_invocation_id) global_id: vec3<u32>,
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    // Initialize local histogram
    atomicStore(&localHistogram[local_id.x], 0u);
    workgroupBarrier();

    // Each thread processes multiple elements
    let elementsPerWorkgroup = (uniforms.count + uniforms.numWorkgroups - 1u) / uniforms.numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, uniforms.count);

    // Count digits for this workgroup's elements
    var idx = startIdx + local_id.x;
    while (idx < endIdx) {
        let depth = depths[idx];
        let digit = (depth >> uniforms.shift) & 0xFFu;
        atomicAdd(&localHistogram[digit], 1u);
        idx += 256u;
    }

    workgroupBarrier();

    // Write local histogram to global memory
    let globalOffset = wg_id.x * 256u + local_id.x;
    histograms[globalOffset] = atomicLoad(&localHistogram[local_id.x]);
}
`;
export const radixScanSource = /* wgsl */ `
// Radix Sort - Prefix Sum (Scan) Pass
// =====================================
// Part 2 of 3-stage radix sort (histogram -> scan -> scatter)
//
// Algorithm: Blelloch Parallel Prefix Sum
// Source: Blelloch, G.E. "Prefix Sums and Their Applications" CMU-CS-90-190, 1990
// Reference: https://www.cs.cmu.edu/~guyb/papers/Ble93.pdf
//
// Purpose: Compute global write offsets for each digit by performing prefix sum
// across all workgroup histograms. This determines where each digit's elements
// should be placed in the final sorted order.
//
// Algorithm (Blelloch parallel scan):
// 1. Sum each digit's count across all workgroups (column sum)
// 2. Perform exclusive prefix sum across 256 digits
// 3. Add global offsets back to per-workgroup histograms
//
// After this pass, histograms[wg * 256 + digit] contains the global starting
// index for elements with that digit in that workgroup.
//
// Performance: O(numWorkgroups * 256), runs on single workgroup

struct Uniforms {
    numWorkgroups: u32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
};

@group(0) @binding(0) var<storage, read_write> histograms: array<u32>;  // 256 * numWorkgroups
@group(0) @binding(1) var<storage, read_write> globalOffsets: array<u32>;  // 256 digit offsets
@group(0) @binding(2) var<uniform> uniforms: Uniforms;

var<workgroup> temp: array<u32, 256>;

// Single workgroup processes all 256 digits
// Each digit sums its histogram across all workgroups
@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>
) {
    let digit = local_id.x;

    // Sum this digit's count across all workgroups
    var digitTotal = 0u;
    for (var wg = 0u; wg < uniforms.numWorkgroups; wg++) {
        let count = histograms[wg * 256u + digit];
        // Store prefix sum for this workgroup
        histograms[wg * 256u + digit] = digitTotal;
        digitTotal += count;
    }

    // Store digit total in shared memory
    temp[digit] = digitTotal;
    workgroupBarrier();

    // Parallel prefix sum across digits (Blelloch scan)
    // Up-sweep
    for (var stride = 1u; stride < 256u; stride *= 2u) {
        let idx = (digit + 1u) * stride * 2u - 1u;
        if (idx < 256u) {
            temp[idx] += temp[idx - stride];
        }
        workgroupBarrier();
    }

    // Clear last element for exclusive scan
    if (digit == 255u) {
        temp[255u] = 0u;
    }
    workgroupBarrier();

    // Down-sweep
    for (var stride = 128u; stride > 0u; stride /= 2u) {
        let idx = (digit + 1u) * stride * 2u - 1u;
        if (idx < 256u) {
            let t = temp[idx - stride];
            temp[idx - stride] = temp[idx];
            temp[idx] += t;
        }
        workgroupBarrier();
    }

    // Write global offset for this digit
    globalOffsets[digit] = temp[digit];

    // Update histograms with global offsets
    for (var wg = 0u; wg < uniforms.numWorkgroups; wg++) {
        histograms[wg * 256u + digit] += temp[digit];
    }
}
`;
export const radixScatterSource = /* wgsl */ `
// Radix Sort - Stable Scatter Pass
// =================================
// Part 3 of 3-stage radix sort (histogram -> scan -> scatter)
//
// Stability: Uses an 8-word bitmask per digit + countOneBits (countBefore) to
// compute deterministic, stable destinations within each 256-element batch.
// Workgroup memory: localOffsets (1 KiB) + digitMasks (8 KiB) = 9 KiB (< 16 KiB).

struct Uniforms {
    count: u32,
    shift: u32,
    numWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depthsIn: array<u32>;
@group(0) @binding(1) var<storage, read> indicesIn: array<u32>;
@group(0) @binding(2) var<storage, read_write> depthsOut: array<u32>;
@group(0) @binding(3) var<storage, read_write> indicesOut: array<u32>;
@group(0) @binding(4) var<storage, read_write> histograms: array<u32>;  // Pre-computed offsets per workgroup
@group(0) @binding(5) var<uniform> uniforms: Uniforms;

var<workgroup> localOffsets: array<u32, 256>;            // Running base offset per digit (1 KiB)
var<workgroup> digitMasks: array<atomic<u32>, 256 * 8>;  // 256-bit presence mask per digit (8 KiB)

@compute
@workgroup_size(256)
fn main(
    @builtin(global_invocation_id) global_id: vec3<u32>,
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    let tid = local_id.x;
    let myWord = tid >> 5u;
    let myBitMask = 1u << (tid & 31u);
    let lowerMask = myBitMask - 1u;

    // Load workgroup's base offsets and clear presence masks before first batch
    localOffsets[tid] = histograms[wg_id.x * 256u + tid];
    for (var w = 0u; w < 8u; w++) {
        atomicStore(&digitMasks[w * 256u + tid], 0u);
    }
    workgroupBarrier();

    // Each workgroup processes a contiguous chunk
    let elementsPerWorkgroup = (uniforms.count + uniforms.numWorkgroups - 1u) / uniforms.numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, uniforms.count);

    // Process in batches of 256
    var batchStart = startIdx;
    while (batchStart < endIdx) {
        let batchEnd = min(batchStart + 256u, endIdx);
        let batchSize = batchEnd - batchStart;
        let idx = batchStart + tid;
        let inBounds = tid < batchSize;

        // Step 1: Load element, compute digit, set thread bit in digit mask
        var depth = 0u;
        var origIdx = 0u;
        var digit = 0u;

        if (inBounds) {
            depth = depthsIn[idx];
            origIdx = indicesIn[idx];
            digit = (depth >> uniforms.shift) & 0xFFu;
            atomicOr(&digitMasks[myWord * 256u + digit], myBitMask);
        }
        workgroupBarrier();

        // Step 2: Stable destination via popcount of lower bits; count digit totals before barrier
        var destIdx = 0u;
        if (inBounds) {
            var countBefore = 0u;
            for (var w = 0u; w < myWord; w++) {
                countBefore += countOneBits(atomicLoad(&digitMasks[w * 256u + digit]));
            }
            countBefore += countOneBits(atomicLoad(&digitMasks[myWord * 256u + digit]) & lowerMask);
            destIdx = localOffsets[digit] + countBefore;
        }
        let hasNextBatch = batchEnd < endIdx;
        var batchDigitCount = 0u;
        if (hasNextBatch) {
            for (var w = 0u; w < 8u; w++) {
                batchDigitCount += countOneBits(atomicLoad(&digitMasks[w * 256u + tid]));
            }
        }
        if (inBounds) {
            depthsOut[destIdx] = depth;
            indicesOut[destIdx] = origIdx;
        }

        // Step 3: Update base offsets and clear digit masks for next batch (skip on final batch)
        if (hasNextBatch) {
            workgroupBarrier();
            localOffsets[tid] += batchDigitCount;
            for (var w = 0u; w < 8u; w++) {
                atomicStore(&digitMasks[w * 256u + tid], 0u);
            }
            workgroupBarrier();
        }

        batchStart = batchEnd;
    }
}
`;
export const radixIndirectHistogramSource = /* wgsl */ `
// Radix Sort - Indirect Count Histogram Pass

struct Uniforms {
    maxCount: u32,
    shift: u32,
    maxWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depths: array<u32>;
@group(0) @binding(1) var<storage, read_write> histograms: array<u32>;
@group(0) @binding(2) var<uniform> uniforms: Uniforms;
@group(0) @binding(3) var<storage, read> countBuffer: array<u32>;

var<workgroup> localHistogram: array<atomic<u32>, 256>;
var<workgroup> s_activeCount: u32;

fn activeWorkgroups(count: u32) -> u32 {
    if (count == 0u) {
        return 0u;
    }
    return min(uniforms.maxWorkgroups, (count + 255u) / 256u);
}

@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    if (local_id.x == 0u) {
        s_activeCount = min(countBuffer[0], uniforms.maxCount);
    }
    let count = workgroupUniformLoad(&s_activeCount);
    let numWorkgroups = activeWorkgroups(count);
    if (wg_id.x >= numWorkgroups) {
        return;
    }

    atomicStore(&localHistogram[local_id.x], 0u);
    workgroupBarrier();

    let elementsPerWorkgroup = (count + numWorkgroups - 1u) / numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, count);

    var idx = startIdx + local_id.x;
    while (idx < endIdx) {
        let depth = depths[idx];
        let digit = (depth >> uniforms.shift) & 0xFFu;
        atomicAdd(&localHistogram[digit], 1u);
        idx += 256u;
    }

    workgroupBarrier();

    let globalOffset = wg_id.x * 256u + local_id.x;
    histograms[globalOffset] = atomicLoad(&localHistogram[local_id.x]);
}
`;
export const radixIndirectScanSource = /* wgsl */ `
// Radix Sort - Indirect Count Prefix Sum Pass

struct Uniforms {
    maxCount: u32,
    _shift: u32,
    maxWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read_write> histograms: array<u32>;
@group(0) @binding(1) var<storage, read_write> globalOffsets: array<u32>;
@group(0) @binding(2) var<uniform> uniforms: Uniforms;
@group(0) @binding(3) var<storage, read> countBuffer: array<u32>;

var<workgroup> temp: array<u32, 256>;
var<workgroup> s_activeCount: u32;

fn activeWorkgroups(count: u32) -> u32 {
    if (count == 0u) {
        return 0u;
    }
    return min(uniforms.maxWorkgroups, (count + 255u) / 256u);
}

@compute
@workgroup_size(256)
fn main(@builtin(local_invocation_id) local_id: vec3<u32>) {
    let digit = local_id.x;
    if (digit == 0u) {
        s_activeCount = min(countBuffer[0], uniforms.maxCount);
    }
    let count = workgroupUniformLoad(&s_activeCount);
    let numWorkgroups = activeWorkgroups(count);

    var digitTotal = 0u;
    for (var wg = 0u; wg < numWorkgroups; wg++) {
        let histogramIdx = wg * 256u + digit;
        let binCount = histograms[histogramIdx];
        histograms[histogramIdx] = digitTotal;
        digitTotal += binCount;
    }

    temp[digit] = digitTotal;
    workgroupBarrier();

    for (var stride = 1u; stride < 256u; stride *= 2u) {
        let idx = (digit + 1u) * stride * 2u - 1u;
        if (idx < 256u) {
            temp[idx] += temp[idx - stride];
        }
        workgroupBarrier();
    }

    if (digit == 255u) {
        temp[255u] = 0u;
    }
    workgroupBarrier();

    for (var stride = 128u; stride > 0u; stride /= 2u) {
        let idx = (digit + 1u) * stride * 2u - 1u;
        if (idx < 256u) {
            let t = temp[idx - stride];
            temp[idx - stride] = temp[idx];
            temp[idx] += t;
        }
        workgroupBarrier();
    }

    globalOffsets[digit] = temp[digit];

    for (var wg = 0u; wg < numWorkgroups; wg++) {
        histograms[wg * 256u + digit] += temp[digit];
    }
}
`;
export const radixIndirectScatterSource = /* wgsl */ `
// Radix Sort - Indirect Count Stable Scatter Pass
// Workgroup memory: localOffsets (1 KiB) + digitMasks (8 KiB) = 9 KiB (< 16 KiB).

struct Uniforms {
    maxCount: u32,
    shift: u32,
    maxWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depthsIn: array<u32>;
@group(0) @binding(1) var<storage, read> indicesIn: array<u32>;
@group(0) @binding(2) var<storage, read_write> depthsOut: array<u32>;
@group(0) @binding(3) var<storage, read_write> indicesOut: array<u32>;
@group(0) @binding(4) var<storage, read_write> histograms: array<u32>;
@group(0) @binding(5) var<uniform> uniforms: Uniforms;
@group(0) @binding(6) var<storage, read> countBuffer: array<u32>;

var<workgroup> localOffsets: array<u32, 256>;            // Running base offset per digit (1 KiB)
var<workgroup> digitMasks: array<atomic<u32>, 256 * 8>;  // 256-bit presence mask per digit (8 KiB)
var<workgroup> s_activeCount: u32;

fn activeWorkgroups(count: u32) -> u32 {
    if (count == 0u) {
        return 0u;
    }
    return min(uniforms.maxWorkgroups, (count + 255u) / 256u);
}

@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    let tid = local_id.x;
    let myWord = tid >> 5u;
    let myBitMask = 1u << (tid & 31u);
    let lowerMask = myBitMask - 1u;
    if (tid == 0u) {
        s_activeCount = min(countBuffer[0], uniforms.maxCount);
    }
    let count = workgroupUniformLoad(&s_activeCount);
    let numWorkgroups = activeWorkgroups(count);
    if (wg_id.x >= numWorkgroups) {
        return;
    }

    localOffsets[tid] = histograms[wg_id.x * 256u + tid];
    for (var w = 0u; w < 8u; w++) {
        atomicStore(&digitMasks[w * 256u + tid], 0u);
    }
    workgroupBarrier();

    let elementsPerWorkgroup = (count + numWorkgroups - 1u) / numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, count);

    var batchStart = startIdx;
    while (batchStart < endIdx) {
        let batchEnd = min(batchStart + 256u, endIdx);
        let batchSize = batchEnd - batchStart;
        let idx = batchStart + tid;
        let inBounds = tid < batchSize;

        var depth = 0u;
        var origIdx = 0u;
        var digit = 0u;

        if (inBounds) {
            depth = depthsIn[idx];
            origIdx = indicesIn[idx];
            digit = (depth >> uniforms.shift) & 0xFFu;
            atomicOr(&digitMasks[myWord * 256u + digit], myBitMask);
        }
        workgroupBarrier();

        var destIdx = 0u;
        if (inBounds) {
            var countBefore = 0u;
            for (var w = 0u; w < myWord; w++) {
                countBefore += countOneBits(atomicLoad(&digitMasks[w * 256u + digit]));
            }
            countBefore += countOneBits(atomicLoad(&digitMasks[myWord * 256u + digit]) & lowerMask);
            destIdx = localOffsets[digit] + countBefore;
        }
        let hasNextBatch = batchEnd < endIdx;
        var batchDigitCount = 0u;
        if (hasNextBatch) {
            for (var w = 0u; w < 8u; w++) {
                batchDigitCount += countOneBits(atomicLoad(&digitMasks[w * 256u + tid]));
            }
        }
        if (inBounds) {
            depthsOut[destIdx] = depth;
            indicesOut[destIdx] = origIdx;
        }

        if (hasNextBatch) {
            workgroupBarrier();
            localOffsets[tid] += batchDigitCount;
            for (var w = 0u; w < 8u; w++) {
                atomicStore(&digitMasks[w * 256u + tid], 0u);
            }
            workgroupBarrier();
        }

        batchStart = batchEnd;
    }
}
`;
export const radixIndirectCopyBackSource = /* wgsl */ `
// Radix Sort - Indirect Count Copy-Back Pass

struct Uniforms {
    maxCount: u32,
    _shift: u32,
    maxWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depthsIn: array<u32>;
@group(0) @binding(1) var<storage, read> indicesIn: array<u32>;
@group(0) @binding(2) var<storage, read_write> depthsOut: array<u32>;
@group(0) @binding(3) var<storage, read_write> indicesOut: array<u32>;
@group(0) @binding(4) var<uniform> uniforms: Uniforms;
@group(0) @binding(5) var<storage, read> countBuffer: array<u32>;

fn activeCount() -> u32 {
    return min(countBuffer[0], uniforms.maxCount);
}

fn activeWorkgroups(count: u32) -> u32 {
    if (count == 0u) {
        return 0u;
    }
    return min(uniforms.maxWorkgroups, (count + 255u) / 256u);
}

@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    let count = activeCount();
    let numWorkgroups = activeWorkgroups(count);
    if (wg_id.x >= numWorkgroups) {
        return;
    }

    let elementsPerWorkgroup = (count + numWorkgroups - 1u) / numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, count);

    var idx = startIdx + local_id.x;
    while (idx < endIdx) {
        depthsOut[idx] = depthsIn[idx];
        indicesOut[idx] = indicesIn[idx];
        idx += 256u;
    }
}
`;
// ---- Radix 4-bit Sort Shaders ----
export const radix4HistogramSource = /* wgsl */ `
// Radix4 Sort - Histogram Pass
// =============================
// Part 1 of 3-stage 4-bit radix sort (histogram -> scan -> scatter)
//
// Purpose: Count occurrences of each 4-bit digit (0-15) within each workgroup's
// portion of the data. Uses 16-bin shared memory histogram (vs 256 for 8-bit).
//
// Algorithm:
// 1. Each workgroup processes a contiguous chunk of elements
// 2. Threads collaboratively count digits using 16 shared memory atomics
// 3. Final histogram is written to global memory (16 counts per workgroup)

struct Uniforms {
    count: u32,
    shift: u32,
    numWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depths: array<u32>;
@group(0) @binding(1) var<storage, read_write> histograms: array<u32>;  // 16 * numWorkgroups
@group(0) @binding(2) var<uniform> uniforms: Uniforms;

var<workgroup> localHistogram: array<atomic<u32>, 16>;

@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    // Initialize local histogram (only first 16 threads)
    if (local_id.x < 16u) {
        atomicStore(&localHistogram[local_id.x], 0u);
    }
    workgroupBarrier();

    // Each thread processes multiple elements
    let elementsPerWorkgroup = (uniforms.count + uniforms.numWorkgroups - 1u) / uniforms.numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, uniforms.count);

    var idx = startIdx + local_id.x;
    while (idx < endIdx) {
        let depth = depths[idx];
        let digit = (depth >> uniforms.shift) & 0xFu;
        atomicAdd(&localHistogram[digit], 1u);
        idx += 256u;
    }

    workgroupBarrier();

    // Write local histogram to global memory (only first 16 threads)
    if (local_id.x < 16u) {
        histograms[wg_id.x * 16u + local_id.x] = atomicLoad(&localHistogram[local_id.x]);
    }
}
`;
export const radix4ScanSource = /* wgsl */ `
// Radix4 Sort - Prefix Sum (Scan) Pass
// ======================================
// Part 2 of 3-stage 4-bit radix sort (histogram -> scan -> scatter)
//
// Purpose: Compute global write offsets for each of 16 digits by performing
// prefix sum across all workgroup histograms.
//
// Algorithm:
// 1. Each of 16 threads sums its digit's count across all workgroups
// 2. Blelloch parallel exclusive prefix sum across 16 digits (4 up-sweep + 4 down-sweep)
// 3. Add global offsets back to per-workgroup histograms

struct Uniforms {
    numWorkgroups: u32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
};

@group(0) @binding(0) var<storage, read_write> histograms: array<u32>;  // 16 * numWorkgroups
@group(0) @binding(1) var<storage, read_write> globalOffsets: array<u32>;  // 16 digit offsets
@group(0) @binding(2) var<uniform> uniforms: Uniforms;

var<workgroup> temp: array<u32, 16>;

@compute
@workgroup_size(16)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>
) {
    let digit = local_id.x;

    // Sum this digit's count across all workgroups
    var digitTotal = 0u;
    for (var wg = 0u; wg < uniforms.numWorkgroups; wg++) {
        let count = histograms[wg * 16u + digit];
        histograms[wg * 16u + digit] = digitTotal;
        digitTotal += count;
    }

    // Store digit total in shared memory
    temp[digit] = digitTotal;
    workgroupBarrier();

    // Parallel prefix sum across 16 digits (Blelloch scan)
    // Up-sweep (4 steps for 16 elements)
    for (var stride = 1u; stride < 16u; stride *= 2u) {
        let idx = (digit + 1u) * stride * 2u - 1u;
        if (idx < 16u) {
            temp[idx] += temp[idx - stride];
        }
        workgroupBarrier();
    }

    // Clear last element for exclusive scan
    if (digit == 15u) {
        temp[15u] = 0u;
    }
    workgroupBarrier();

    // Down-sweep (4 steps)
    for (var stride = 8u; stride > 0u; stride /= 2u) {
        let idx = (digit + 1u) * stride * 2u - 1u;
        if (idx < 16u) {
            let t = temp[idx - stride];
            temp[idx - stride] = temp[idx];
            temp[idx] += t;
        }
        workgroupBarrier();
    }

    // Write global offset for this digit
    globalOffsets[digit] = temp[digit];

    // Update histograms with global offsets
    for (var wg = 0u; wg < uniforms.numWorkgroups; wg++) {
        histograms[wg * 16u + digit] += temp[digit];
    }
}
`;
export const radix4ScatterSource = /* wgsl */ `
// Radix4 Sort - Stable Scatter Pass
// ===================================
// Part 3 of 3-stage 4-bit radix sort (histogram -> scan -> scatter)
//
// Stability: Uses an 8-word bitmask per digit + countOneBits (countBefore).
// Workgroup memory: localOffsets (64 B) + digitMasks (512 B) = 576 B (< 16 KiB).

struct Uniforms {
    count: u32,
    shift: u32,
    numWorkgroups: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read> depthsIn: array<u32>;
@group(0) @binding(1) var<storage, read> indicesIn: array<u32>;
@group(0) @binding(2) var<storage, read_write> depthsOut: array<u32>;
@group(0) @binding(3) var<storage, read_write> indicesOut: array<u32>;
@group(0) @binding(4) var<storage, read_write> histograms: array<u32>;  // Pre-computed offsets
@group(0) @binding(5) var<uniform> uniforms: Uniforms;

var<workgroup> localOffsets: array<u32, 16>;           // Running base offset per digit (64 B)
var<workgroup> digitMasks: array<atomic<u32>, 16 * 8>; // 256-bit presence mask per digit (512 B)

@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>
) {
    let tid = local_id.x;
    let myWord = tid >> 5u;
    let myBitMask = 1u << (tid & 31u);
    let lowerMask = myBitMask - 1u;

    // Load workgroup's base offsets into shared memory (only first 16 threads)
    if (tid < 16u) {
        localOffsets[tid] = histograms[wg_id.x * 16u + tid];
    }
    workgroupBarrier();

    // Each workgroup processes a contiguous chunk
    let elementsPerWorkgroup = (uniforms.count + uniforms.numWorkgroups - 1u) / uniforms.numWorkgroups;
    let startIdx = wg_id.x * elementsPerWorkgroup;
    let endIdx = min(startIdx + elementsPerWorkgroup, uniforms.count);

    // Process in batches of 256
    var batchStart = startIdx;
    while (batchStart < endIdx) {
        let batchEnd = min(batchStart + 256u, endIdx);
        let batchSize = batchEnd - batchStart;
        let idx = batchStart + tid;
        let inBounds = tid < batchSize;

        // Clear per-digit 256-bit presence masks (128 words cleared in parallel)
        if (tid < 128u) {
            atomicStore(&digitMasks[tid], 0u);
        }
        workgroupBarrier();

        // Step 1: Load element, compute 4-bit digit, set thread bit in digit mask
        var depth = 0u;
        var origIdx = 0u;
        var digit = 0u;

        if (inBounds) {
            depth = depthsIn[idx];
            origIdx = indicesIn[idx];
            digit = (depth >> uniforms.shift) & 0xFu;
            atomicOr(&digitMasks[myWord * 16u + digit], myBitMask);
        }
        workgroupBarrier();

        // Step 2: Stable destination via popcount of lower bits in same-digit mask
        if (inBounds) {
            var countBefore = 0u;
            for (var w = 0u; w < myWord; w++) {
                countBefore += countOneBits(atomicLoad(&digitMasks[w * 16u + digit]));
            }
            countBefore += countOneBits(atomicLoad(&digitMasks[myWord * 16u + digit]) & lowerMask);
            let destIdx = localOffsets[digit] + countBefore;
            depthsOut[destIdx] = depth;
            indicesOut[destIdx] = origIdx;
        }
        workgroupBarrier();

        // Step 3: Update base offsets for next batch (only first 16 threads)
        if (tid < 16u) {
            var batchDigitCount = 0u;
            for (var w = 0u; w < 8u; w++) {
                batchDigitCount += countOneBits(atomicLoad(&digitMasks[w * 16u + tid]));
            }
            localOffsets[tid] += batchDigitCount;
        }
        workgroupBarrier();

        batchStart += 256u;
    }
}
`;
// ---- Bitonic Sort Shader ----
export const bitonicSortSource = /* wgsl */ `
// Bitonic Sort for Gaussian depth ordering
// Based on https://en.wikipedia.org/wiki/Bitonic_sorter

struct SortUniforms {
    j: u32,
    k: u32,
    count: u32,
    _pad: u32,
};

@group(0) @binding(0) var<storage, read_write> indices: array<u32>;
@group(0) @binding(1) var<storage, read_write> depths: array<u32>;  // Quantized depths for faster integer comparison
@group(0) @binding(2) var<uniform> uniforms: SortUniforms;

// Use 2D dispatch to handle >16M elements
@compute
@workgroup_size(256)
fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
    // 2D global_id: x varies fastest, then y
    let i = global_id.x + global_id.y * 65535u * 256u;
    if (i >= uniforms.count) {
        return;
    }

    let j = uniforms.j;
    let k = uniforms.k;

    // XOR partner index
    let i_xor_j = i ^ j;

    // Only process if we're the lower index of the pair
    if (i_xor_j <= i) {
        return;
    }

    // Bounds check for partner
    if (i_xor_j >= uniforms.count) {
        return;
    }

    // Determine sort direction based on k
    let ascending = (i & k) == 0;

    // Compare and swap
    let depth_i = depths[i];
    let depth_partner = depths[i_xor_j];

    let should_swap = select(
        (depth_i < depth_partner),  // descending: swap if i < partner
        (depth_i > depth_partner),  // ascending: swap if i > partner
        ascending
    );

    if (should_swap) {
        // Swap depths
        depths[i] = depth_partner;
        depths[i_xor_j] = depth_i;

        // Swap indices
        let idx_i = indices[i];
        let idx_partner = indices[i_xor_j];
        indices[i] = idx_partner;
        indices[i_xor_j] = idx_i;
    }
}
`;
// ---- Counting Sort Shaders ----
export const countHistogramSource = /* wgsl */ `
// Counting Sort - Histogram Pass
// ===============================
// Part 1 of 3-stage counting sort (histogram -> prefix sum -> scatter)
//
// Purpose: Count occurrences of each 16-bit bucket (top 16 bits of depth).
// Uses 65536 global atomic counters -- no per-workgroup histograms needed.
//
// Performance: O(n) with high parallelism, single pass over data

struct Uniforms {
    count: u32,
    shift: u32,      // Bit shift (16 for top 16 bits)
    _pad0: u32,
    _pad1: u32,
};

@group(0) @binding(0) var<storage, read> depths: array<u32>;
@group(0) @binding(1) var<storage, read_write> histogram: array<atomic<u32>>;  // 65536 entries
@group(0) @binding(2) var<uniform> uniforms: Uniforms;

@compute
@workgroup_size(256)
fn main(
    @builtin(global_invocation_id) global_id: vec3<u32>,
    @builtin(num_workgroups) num_wgs: vec3<u32>,
) {
    let totalThreads = num_wgs.x * num_wgs.y * 256u;
    let threadIdx = global_id.y * (num_wgs.x * 256u) + global_id.x;

    var idx = threadIdx;
    while (idx < uniforms.count) {
        let depth = depths[idx];
        let bucket = (depth >> uniforms.shift) & 0xFFFFu;
        atomicAdd(&histogram[bucket], 1u);
        idx += totalThreads;
    }
}
`;
export const countPrefixSumSource = /* wgsl */ `
// Counting Sort - Prefix Sum Pass
// =================================
// Part 2 of 3-stage counting sort (histogram -> prefix sum -> scatter)
//
// Purpose: Convert 65536 bucket counts into exclusive prefix sums (write offsets).
// Single workgroup of 256 threads, each processes 256 sequential buckets.
//
// Algorithm:
// Phase 1: Each thread sequentially prefix-sums its 256 buckets, stores thread total
// Phase 2: Blelloch parallel scan across 256 partial sums
// Phase 3: Each thread adds its global offset back to its 256 entries
//
// After this pass, histogram[bucket] = starting index for that bucket in sorted output.

@group(0) @binding(0) var<storage, read_write> histogram: array<u32>;  // 65536 entries (in-place)


var<workgroup> temp: array<u32, 256>;

@compute
@workgroup_size(256)
fn main(
    @builtin(local_invocation_id) local_id: vec3<u32>,
) {
    let tid = local_id.x;
    let bucketStart = tid * 256u;
    let bucketEnd = bucketStart + 256u;

    // Phase 1: Sequential prefix sum within this thread's 256 buckets
    var runningSum = 0u;
    for (var b = bucketStart; b < bucketEnd; b++) {
        let count = histogram[b];
        histogram[b] = runningSum;
        runningSum += count;
    }

    // Store thread total for parallel scan

    temp[tid] = runningSum;
    workgroupBarrier();

    // Phase 2: Blelloch parallel exclusive prefix sum across 256 thread totals
    // Up-sweep (reduce)
    for (var stride = 1u; stride < 256u; stride *= 2u) {
        let idx = (tid + 1u) * stride * 2u - 1u;
        if (idx < 256u) {
            temp[idx] += temp[idx - stride];
        }
        workgroupBarrier();
    }

    // Clear last element for exclusive scan
    if (tid == 255u) {
        temp[255u] = 0u;
    }
    workgroupBarrier();

    // Down-sweep
    for (var stride = 128u; stride > 0u; stride /= 2u) {
        let idx = (tid + 1u) * stride * 2u - 1u;
        if (idx < 256u) {
            let t = temp[idx - stride];
            temp[idx - stride] = temp[idx];
            temp[idx] += t;
        }
        workgroupBarrier();
    }

    // Phase 3: Add global offset to each thread's local prefix sums
    let globalOffset = temp[tid];
    for (var b = bucketStart; b < bucketEnd; b++) {
        histogram[b] += globalOffset;
    }
}
`;
export const countScatterSource = /* wgsl */ `
// Counting Sort - Scatter Pass
// =============================
// Part 3 of 3-stage counting sort (histogram -> prefix sum -> scatter)
//
// Purpose: Place each element at its sorted position using atomic offsets.
// Each thread reads its depth, determines bucket, atomicAdds the offset to get
// a unique write position, and writes depth+index to output buffers.
//
// Note: Unstable within buckets (elements with same top-16-bit depth may be
// reordered). This is acceptable for Gaussian splatting where sub-bucket
// ordering has negligible visual impact.

struct Uniforms {
    count: u32,
    shift: u32,
    _pad0: u32,
    _pad1: u32,
};

@group(0) @binding(0) var<storage, read> depthsIn: array<u32>;
@group(0) @binding(1) var<storage, read> indicesIn: array<u32>;
@group(0) @binding(2) var<storage, read_write> depthsOut: array<u32>;
@group(0) @binding(3) var<storage, read_write> indicesOut: array<u32>;
@group(0) @binding(4) var<storage, read_write> offsets: array<atomic<u32>>;  // 65536 entries
@group(0) @binding(5) var<uniform> uniforms: Uniforms;

@compute
@workgroup_size(256)
fn main(
    @builtin(global_invocation_id) global_id: vec3<u32>,
    @builtin(num_workgroups) num_wgs: vec3<u32>,
) {
    let totalThreads = num_wgs.x * num_wgs.y * 256u;
    let threadIdx = global_id.y * (num_wgs.x * 256u) + global_id.x;

    var idx = threadIdx;
    while (idx < uniforms.count) {
        let depth = depthsIn[idx];
        let index = indicesIn[idx];
        let bucket = (depth >> uniforms.shift) & 0xFFFFu;
        let pos = atomicAdd(&offsets[bucket], 1u);
        depthsOut[pos] = depth;
        indicesOut[pos] = index;
        idx += totalThreads;
    }
}
`;
