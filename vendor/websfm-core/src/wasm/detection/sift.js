/* @ts-self-types="./sift.d.ts" */

/**
 * Detect SIFT keypoints and compute 128-d descriptors.
 *
 * `max_orientations` (1..=4; 0 is treated as 1): every scale-space extremum yields
 * its dominant orientation plus up to `max_orientations - 1` further histogram peaks
 * within ORI_PEAK_RATIO of it, each as a separate keypoint with its own descriptor at
 * the SAME x, y, scale and response ("siblings"). 1 reproduces the single-orientation
 * detector exactly. Siblings count toward `max_keypoints` and the counts below, as in
 * COLMAP (`max_num_orientations`, default 2).
 *
 * Returns a flat `Float32Array` with `STRIDE` (133) values per keypoint:
 * `[x, y, scale, response, angle, d0..d127, ...]`
 * where `x`/`y` are in input-image pixel coordinates, followed by TWO trailing
 * values: `raw_found` = keypoints surviving near-duplicate suppression but *before*
 * the `max_keypoints` cap (so callers can report how many were dropped to the cap),
 * then `suppressed` = keypoints dropped as near-duplicate positions (multiple
 * scale/octave DoG extrema collapsing onto one visual location). A degenerate input
 * (zero-size / short buffer) returns an empty vec; a valid image with no extrema
 * returns `[0.0, 0.0]`. Parse as `kept = floor((len - 2) / STRIDE)`,
 * `raw = flat[len-2]`, `suppressed = flat[len-1]`.
 *
 * `subpixel`: describe each keypoint at its refined sub-pixel position, test it for an
 * edge at the sample refinement converged at, and keep one keypoint per converged sample
 * (`window_anchor`). Off: the windows on the truncated pixel and the discrete extremum's
 * sample, as before; the app's `siftSubpixel` tuning flag picks it while it is measured.
 * @param {Uint8Array} rgba
 * @param {number} width
 * @param {number} height
 * @param {number} contrast_threshold
 * @param {number} max_keypoints
 * @param {number} max_orientations
 * @param {boolean} subpixel
 * @returns {Float32Array}
 */
export function detect_sift(rgba, width, height, contrast_threshold, max_keypoints, max_orientations, subpixel) {
    const ptr0 = passArray8ToWasm0(rgba, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.detect_sift(ptr0, len0, width, height, contrast_threshold, max_keypoints, max_orientations, subpixel);
    var v2 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v2;
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            const offset = table.grow(4);
            table.set(0, undefined);
            table.set(offset + 0, undefined);
            table.set(offset + 1, null);
            table.set(offset + 2, true);
            table.set(offset + 3, false);
        },
    };
    return {
        __proto__: null,
        "./sift_bg.js": import0,
    };
}

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedFloat32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = module.ok && expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;


    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('sift_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
