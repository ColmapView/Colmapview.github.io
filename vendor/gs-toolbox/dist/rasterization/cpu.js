import { evalSH } from '../data/sh';
export function renderToTensors(options) {
    return rasterizationCPU(options);
}
export function rasterizationCPU(options) {
    const mode = options.renderMode ?? 'RGB';
    const projection = projectGaussians(options);
    const cameras = normalizeCameras(options.viewmats, options.Ks);
    const sourceChannels = getSourceChannelCount(options);
    const outputChannels = getOutputChannelCount(mode, sourceChannels);
    const pixelCount = projection.cameraCount * options.width * options.height;
    const renderColors = new Float32Array(pixelCount * outputChannels);
    const renderAlphas = new Float32Array(pixelCount);
    const accumDepth = usesDepth(mode) ? new Float32Array(pixelCount) : null;
    validatePositiveInteger(options.width, 'width');
    validatePositiveInteger(options.height, 'height');
    for (let cameraIndex = 0; cameraIndex < projection.cameraCount; cameraIndex++) {
        const order = sortedVisibleIndices(projection, cameraIndex);
        for (const gaussianIndex of order) {
            rasterizeGaussian(options, projection, cameras[cameraIndex], cameraIndex, gaussianIndex, sourceChannels, outputChannels, renderColors, renderAlphas, accumDepth);
        }
        applyBackground(options, cameraIndex, sourceChannels, outputChannels, renderColors, renderAlphas);
    }
    if (mode === 'ED' || mode === 'RGB+ED') {
        divideExpectedDepth(mode, sourceChannels, outputChannels, renderColors, renderAlphas);
    }
    const meta = {
        cameraCount: projection.cameraCount,
        gaussianCount: projection.gaussianCount,
        width: options.width,
        height: options.height,
        channels: outputChannels,
        sourceChannels,
        colorShape: [projection.cameraCount, options.height, options.width, outputChannels],
        alphaShape: [projection.cameraCount, options.height, options.width, 1],
        renderMode: mode,
        channelChunk: options.channelChunk ?? 32,
        radii: projection.radii,
        means2d: projection.means2d,
        depths: projection.depths,
        conics: projection.conics,
    };
    return {
        renderColors,
        renderAlphas,
        render_colors: renderColors,
        render_alphas: renderAlphas,
        meta,
    };
}
export function fullyFusedProjectionCPU(options) {
    const projected = projectGaussians(options);
    return {
        cameraCount: projected.cameraCount,
        gaussianCount: projected.gaussianCount,
        radii: projected.radii,
        means2d: projected.means2d,
        depths: projected.depths,
        conics: projected.conics,
    };
}
export function isectTilesCPU(projection, tileSize, tileWidth, tileHeight, sort = true) {
    validatePositiveInteger(tileSize, 'tileSize');
    validatePositiveInteger(tileWidth, 'tileWidth');
    validatePositiveInteger(tileHeight, 'tileHeight');
    const count = projection.gaussianCount;
    const tilesPerGaussian = new Uint32Array(projection.cameraCount * count);
    const pairs = [];
    for (let cameraIndex = 0; cameraIndex < projection.cameraCount; cameraIndex++) {
        for (let gaussianIndex = 0; gaussianIndex < count; gaussianIndex++) {
            const scalarOffset = cameraIndex * count + gaussianIndex;
            const vec2Offset = scalarOffset * 2;
            const radiusX = projection.radii[vec2Offset];
            const radiusY = projection.radii[vec2Offset + 1];
            if (radiusX <= 0 || radiusY <= 0)
                continue;
            const meanX = projection.means2d[vec2Offset];
            const meanY = projection.means2d[vec2Offset + 1];
            const rawMinTileX = Math.floor((meanX - radiusX) / tileSize);
            const rawMaxTileX = Math.floor((meanX + radiusX) / tileSize);
            const rawMinTileY = Math.floor((meanY - radiusY) / tileSize);
            const rawMaxTileY = Math.floor((meanY + radiusY) / tileSize);
            if (!Number.isFinite(rawMinTileX) || !Number.isFinite(rawMaxTileX) ||
                !Number.isFinite(rawMinTileY) || !Number.isFinite(rawMaxTileY) ||
                rawMaxTileX < 0 || rawMinTileX >= tileWidth ||
                rawMaxTileY < 0 || rawMinTileY >= tileHeight) {
                continue;
            }
            const minTileX = clampInt(rawMinTileX, 0, tileWidth - 1);
            const maxTileX = clampInt(rawMaxTileX, 0, tileWidth - 1);
            const minTileY = clampInt(rawMinTileY, 0, tileHeight - 1);
            const maxTileY = clampInt(rawMaxTileY, 0, tileHeight - 1);
            const depthKey = quantizeDepthForKey(projection.depths[scalarOffset]);
            for (let ty = minTileY; ty <= maxTileY; ty++) {
                for (let tx = minTileX; tx <= maxTileX; tx++) {
                    const tileId = cameraIndex * tileWidth * tileHeight + ty * tileWidth + tx;
                    const key = (BigInt(tileId) << 32n) | BigInt(depthKey);
                    pairs.push({ key, id: gaussianIndex });
                    tilesPerGaussian[scalarOffset]++;
                }
            }
        }
    }
    if (sort) {
        pairs.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : a.id - b.id);
    }
    const isectIds = new BigUint64Array(pairs.length);
    const flattenIds = new Uint32Array(pairs.length);
    for (let i = 0; i < pairs.length; i++) {
        isectIds[i] = pairs[i].key;
        flattenIds[i] = pairs[i].id;
    }
    return { tilesPerGaussian, isectIds, flattenIds };
}
export function isectOffsetEncodeCPU(isectIds, nImages, tileWidth, tileHeight) {
    validatePositiveInteger(nImages, 'nImages');
    validatePositiveInteger(tileWidth, 'tileWidth');
    validatePositiveInteger(tileHeight, 'tileHeight');
    const tileCount = nImages * tileWidth * tileHeight;
    const offsets = new Uint32Array(tileCount + 1);
    offsets.fill(isectIds.length);
    for (let i = 0; i < isectIds.length; i++) {
        const tileId = Number(isectIds[i] >> 32n);
        if (tileId >= 0 && tileId < tileCount && offsets[tileId] === isectIds.length) {
            offsets[tileId] = i;
        }
    }
    let next = isectIds.length;
    offsets[tileCount] = isectIds.length;
    for (let tile = tileCount - 1; tile >= 0; tile--) {
        if (offsets[tile] === isectIds.length) {
            offsets[tile] = next;
        }
        else {
            next = offsets[tile];
        }
    }
    return offsets;
}
export function rasterizeToPixelsCPU(projection, colors, opacities, width, height, options) {
    const count = projection.gaussianCount;
    const mode = options.renderMode ?? 'RGB';
    const outputChannels = getOutputChannelCount(mode, options.colorChannels);
    const pixelCount = projection.cameraCount * width * height;
    const renderColors = new Float32Array(pixelCount * outputChannels);
    const renderAlphas = new Float32Array(pixelCount);
    const sigmas = new Float32Array(projection.cameraCount * count * 2);
    for (let i = 0; i < projection.cameraCount * count; i++) {
        const conicBase = i * 3;
        const sigmaBase = i * 2;
        sigmas[sigmaBase] = projection.conics[conicBase] > 0 ? Math.sqrt(1 / projection.conics[conicBase]) : 0;
        sigmas[sigmaBase + 1] = projection.conics[conicBase + 2] > 0 ? Math.sqrt(1 / projection.conics[conicBase + 2]) : 0;
    }
    const prepared = {
        cameraCount: projection.cameraCount,
        gaussianCount: projection.gaussianCount,
        radii: projection.radii,
        means2d: projection.means2d,
        depths: projection.depths,
        conics: projection.conics,
        sigmas,
    };
    const cloud = {
        count,
        positions: new Float32Array(count * 3),
        scales: new Float32Array(count * 3).fill(1),
        rotations: new Float32Array(count * 4),
        opacities,
        sh0: new Float32Array(count * 3),
        shDegree: 0,
    };
    const rasterOptions = {
        cloud,
        viewmats: repeatedMatrices(identity4(), projection.cameraCount),
        Ks: repeatedMatrices(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]), projection.cameraCount),
        width,
        height,
        colors,
        colorChannels: options.colorChannels,
        backgrounds: options.backgrounds,
        renderMode: mode,
        channelChunk: options.channelChunk,
    };
    const cameras = normalizeCameras(rasterOptions.viewmats, rasterOptions.Ks);
    for (let cameraIndex = 0; cameraIndex < projection.cameraCount; cameraIndex++) {
        const order = sortedVisibleIndices(prepared, cameraIndex);
        for (const gaussianIndex of order) {
            rasterizeGaussian(rasterOptions, prepared, cameras[cameraIndex], cameraIndex, gaussianIndex, options.colorChannels, outputChannels, renderColors, renderAlphas, null);
        }
        applyBackground(rasterOptions, cameraIndex, options.colorChannels, outputChannels, renderColors, renderAlphas);
    }
    if (mode === 'ED' || mode === 'RGB+ED') {
        divideExpectedDepth(mode, options.colorChannels, outputChannels, renderColors, renderAlphas);
    }
    const meta = {
        cameraCount: projection.cameraCount,
        gaussianCount: projection.gaussianCount,
        width,
        height,
        channels: outputChannels,
        sourceChannels: options.colorChannels,
        colorShape: [projection.cameraCount, height, width, outputChannels],
        alphaShape: [projection.cameraCount, height, width, 1],
        renderMode: mode,
        channelChunk: options.channelChunk ?? 32,
        radii: projection.radii,
        means2d: projection.means2d,
        depths: projection.depths,
        conics: projection.conics,
    };
    return {
        renderColors,
        renderAlphas,
        render_colors: renderColors,
        render_alphas: renderAlphas,
        meta,
    };
}
function projectGaussians(options) {
    validatePositiveInteger(options.width, 'width');
    validatePositiveInteger(options.height, 'height');
    const cameras = normalizeCameras(options.viewmats, options.Ks);
    const count = options.cloud.count;
    const cameraCount = cameras.length;
    const radii = new Float32Array(cameraCount * count * 2);
    const means2d = new Float32Array(cameraCount * count * 2);
    const depths = new Float32Array(cameraCount * count);
    const conics = new Float32Array(cameraCount * count * 3);
    const sigmas = new Float32Array(cameraCount * count * 2);
    const compensations = new Float32Array(cameraCount * count);
    const near = options.nearPlane ?? 0.01;
    const far = options.farPlane ?? 1e10;
    const radiusClip = options.radiusClip ?? 0;
    const eps2d = options.eps2d ?? 0.3;
    const antialiasing = options.antialiasing ?? true;
    const opacityThreshold = options.opacityThreshold ?? 0;
    const alphaThreshold = opacityThreshold > 0 ? opacityThreshold : (1 / 255);
    const projMatrix = options.projMatrix;
    for (let c = 0; c < cameraCount; c++) {
        const camera = cameras[c];
        const fx = camera.K[0];
        const fy = camera.K[4];
        const cx = camera.K[2];
        const cy = camera.K[5];
        let cxTan = 0;
        let cyTan = 0;
        let limX = 1.3 * 0.5 * options.width / Math.max(Math.abs(fx), 1e-6);
        let limY = 1.3 * 0.5 * options.height / Math.max(Math.abs(fy), 1e-6);
        if (projMatrix && projMatrix.length >= 16 && Math.abs(projMatrix[0]) > 1e-6 && Math.abs(projMatrix[5]) > 1e-6) {
            cxTan = -projMatrix[8] / projMatrix[0];
            cyTan = -projMatrix[9] / projMatrix[5];
            limX = 1.3 / Math.abs(projMatrix[0]);
            limY = 1.3 / Math.abs(projMatrix[5]);
        }
        else if (Math.abs(fx) > 1e-6 && Math.abs(fy) > 1e-6) {
            cxTan = (0.5 * options.width - cx) / fx;
            cyTan = (cy - 0.5 * options.height) / fy;
        }
        for (let i = 0; i < count; i++) {
            const p = transformPoint(camera.view, options.cloud.positions[i * 3], options.cloud.positions[i * 3 + 1], options.cloud.positions[i * 3 + 2]);
            const depth = -p[2];
            const scalarOffset = c * count + i;
            depths[scalarOffset] = depth;
            if (!(depth > near) || !(depth < far) || !(options.cloud.opacities[i] >= opacityThreshold)) {
                continue;
            }
            const scaleX = Math.max(1e-6, options.cloud.scales[i * 3]);
            const scaleY = Math.max(1e-6, options.cloud.scales[i * 3 + 1]);
            const scaleZ = Math.max(1e-6, options.cloud.scales[i * 3 + 2]);
            const rCols = quatToMat3Columns(options.cloud.rotations, i * 4);
            const rs0 = [rCols[0][0] * scaleX, rCols[0][1] * scaleX, rCols[0][2] * scaleX];
            const rs1 = [rCols[1][0] * scaleY, rCols[1][1] * scaleY, rCols[1][2] * scaleY];
            const rs2 = [rCols[2][0] * scaleZ, rCols[2][1] * scaleZ, rCols[2][2] * scaleZ];
            const v = camera.view;
            const wRow0 = [v[0], v[4], v[8]];
            const wRow1 = [v[1], v[5], v[9]];
            const wRow2 = [v[2], v[6], v[10]];
            let x;
            let y;
            let jw0;
            let jw1;
            if ((options.cameraModel ?? 'pinhole') === 'ortho') {
                x = p[0] * fx + cx;
                y = cy - p[1] * fy;
                jw0 = [fx * wRow0[0], fx * wRow0[1], fx * wRow0[2]];
                jw1 = [-fy * wRow1[0], -fy * wRow1[1], -fy * wRow1[2]];
            }
            else {
                x = p[0] * fx / depth + cx;
                y = cy - p[1] * fy / depth;
                const tx = Math.max(cxTan - limX, Math.min(cxTan + limX, p[0] / depth)) * depth;
                const ty = Math.max(cyTan - limY, Math.min(cyTan + limY, p[1] / depth)) * depth;
                const invDepth = 1 / depth;
                const invDepth2 = invDepth * invDepth;
                const j00 = fx * invDepth;
                const j02 = fx * tx * invDepth2;
                const j11 = -fy * invDepth;
                const j12 = -fy * ty * invDepth2;
                jw0 = [
                    j00 * wRow0[0] + j02 * wRow2[0],
                    j00 * wRow0[1] + j02 * wRow2[1],
                    j00 * wRow0[2] + j02 * wRow2[2],
                ];
                jw1 = [
                    j11 * wRow1[0] + j12 * wRow2[0],
                    j11 * wRow1[1] + j12 * wRow2[1],
                    j11 * wRow1[2] + j12 * wRow2[2],
                ];
            }
            const t00 = jw0[0] * rs0[0] + jw0[1] * rs0[1] + jw0[2] * rs0[2];
            const t01 = jw0[0] * rs1[0] + jw0[1] * rs1[1] + jw0[2] * rs1[2];
            const t02 = jw0[0] * rs2[0] + jw0[1] * rs2[1] + jw0[2] * rs2[2];
            const t10 = jw1[0] * rs0[0] + jw1[1] * rs0[1] + jw1[2] * rs0[2];
            const t11 = jw1[0] * rs1[0] + jw1[1] * rs1[1] + jw1[2] * rs1[2];
            const t12 = jw1[0] * rs2[0] + jw1[1] * rs2[1] + jw1[2] * rs2[2];
            const a0 = t00 * t00 + t01 * t01 + t02 * t02;
            const cov01 = t00 * t10 + t01 * t11 + t02 * t12;
            const c0 = t10 * t10 + t11 * t11 + t12 * t12;
            const detOrig = Math.max(0, a0 * c0 - cov01 * cov01);
            const cov00 = a0 + eps2d;
            const cov11 = c0 + eps2d;
            const det = cov00 * cov11 - cov01 * cov01;
            if (!(det > 0)) {
                continue;
            }
            const compensation = antialiasing ? Math.sqrt(detOrig / det) : 1;
            const effectiveOpacity = options.cloud.opacities[i] * compensation;
            const extend = effectiveOpacity >= alphaThreshold
                ? (alphaThreshold > 0 ? Math.min(3.33, Math.sqrt(2 * Math.log(effectiveOpacity / alphaThreshold))) : 3.33)
                : 0;
            if (!(extend > 0)) {
                continue;
            }
            const sigmaX = Math.sqrt(Math.max(0, cov00));
            const sigmaY = Math.sqrt(Math.max(0, cov11));
            const radiusX = Math.ceil(extend * sigmaX);
            const radiusY = Math.ceil(extend * sigmaY);
            if (!(Math.max(radiusX, radiusY) > radiusClip)) {
                continue;
            }
            const invDet = 1 / det;
            const vec2Offset = scalarOffset * 2;
            const conicOffset = scalarOffset * 3;
            means2d[vec2Offset] = x;
            means2d[vec2Offset + 1] = y;
            radii[vec2Offset] = radiusX;
            radii[vec2Offset + 1] = radiusY;
            sigmas[vec2Offset] = sigmaX;
            sigmas[vec2Offset + 1] = sigmaY;
            compensations[scalarOffset] = compensation;
            conics[conicOffset] = cov11 * invDet;
            conics[conicOffset + 1] = -cov01 * invDet;
            conics[conicOffset + 2] = cov00 * invDet;
        }
    }
    return { cameraCount, gaussianCount: count, radii, means2d, depths, conics, sigmas, compensations };
}
function rasterizeGaussian(options, projection, camera, cameraIndex, gaussianIndex, sourceChannels, outputChannels, renderColors, renderAlphas, accumDepth) {
    const mode = options.renderMode ?? 'RGB';
    const scalarOffset = cameraIndex * projection.gaussianCount + gaussianIndex;
    const vec2Offset = scalarOffset * 2;
    const radiusX = projection.radii[vec2Offset];
    const radiusY = projection.radii[vec2Offset + 1];
    if (radiusX <= 0 || radiusY <= 0)
        return;
    const meanX = projection.means2d[vec2Offset];
    const meanY = projection.means2d[vec2Offset + 1];
    const conicOffset = scalarOffset * 3;
    const c0 = projection.conics[conicOffset];
    const c1 = projection.conics[conicOffset + 1];
    const c2 = projection.conics[conicOffset + 2];
    const opacity = options.cloud.opacities[gaussianIndex] * (projection.compensations ? projection.compensations[scalarOffset] : 1);
    const depth = projection.depths[scalarOffset];
    const features = getGaussianFeatures(options, camera, gaussianIndex, sourceChannels);
    const minX = Math.max(0, Math.floor(meanX - radiusX));
    const maxX = Math.min(options.width - 1, Math.ceil(meanX + radiusX));
    const minY = Math.max(0, Math.floor(meanY - radiusY));
    const maxY = Math.min(options.height - 1, Math.ceil(meanY + radiusY));
    for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
            const dx = px + 0.5 - meanX;
            const dy = py + 0.5 - meanY;
            const power = -0.5 * (c0 * dx * dx + 2 * c1 * dx * dy + c2 * dy * dy);
            if (power > 0)
                continue;
            const alpha = Math.min(0.99, opacity * Math.exp(power));
            if (alpha < (options.opacityThreshold ?? 0))
                continue;
            const pixel = (cameraIndex * options.height + py) * options.width + px;
            const previousAlpha = renderAlphas[pixel];
            const transmittance = 1 - previousAlpha;
            if (transmittance <= 1e-4)
                continue;
            const weight = alpha * transmittance;
            renderAlphas[pixel] = previousAlpha + weight;
            const colorBase = pixel * outputChannels;
            if (mode === 'D' || mode === 'ED') {
                renderColors[colorBase] += depth * weight;
            }
            else {
                for (let channel = 0; channel < sourceChannels; channel++) {
                    renderColors[colorBase + channel] += features[channel] * weight;
                }
                if (mode === 'RGB+D' || mode === 'RGB+ED') {
                    renderColors[colorBase + sourceChannels] += depth * weight;
                }
            }
            if (accumDepth)
                accumDepth[pixel] += depth * weight;
        }
    }
}
function getGaussianFeatures(options, camera, gaussianIndex, channels) {
    if (options.colors) {
        const offset = gaussianIndex * channels;
        return options.colors.subarray(offset, offset + channels);
    }
    const cloud = options.cloud;
    const sh0 = [
        cloud.sh0[gaussianIndex * 3],
        cloud.sh0[gaussianIndex * 3 + 1],
        cloud.sh0[gaussianIndex * 3 + 2],
    ];
    const numCoeffs = cloud.shDegree > 0 ? (cloud.shDegree + 1) * (cloud.shDegree + 1) - 1 : 0;
    const shN = cloud.shN && numCoeffs > 0
        ? cloud.shN.subarray(gaussianIndex * numCoeffs * 3, (gaussianIndex + 1) * numCoeffs * 3)
        : null;
    const px = cloud.positions[gaussianIndex * 3];
    const py = cloud.positions[gaussianIndex * 3 + 1];
    const pz = cloud.positions[gaussianIndex * 3 + 2];
    let dx = px - camera.position[0];
    let dy = py - camera.position[1];
    let dz = pz - camera.position[2];
    const len = Math.hypot(dx, dy, dz);
    if (len > 0) {
        dx /= len;
        dy /= len;
        dz /= len;
    }
    return new Float32Array(evalSH(sh0, shN, cloud.shDegree, dx, dy, dz));
}
function applyBackground(options, cameraIndex, sourceChannels, outputChannels, renderColors, renderAlphas) {
    const mode = options.renderMode ?? 'RGB';
    if (!options.backgrounds || mode === 'D' || mode === 'ED')
        return;
    for (let py = 0; py < options.height; py++) {
        for (let px = 0; px < options.width; px++) {
            const pixel = (cameraIndex * options.height + py) * options.width + px;
            const transmittance = 1 - renderAlphas[pixel];
            if (transmittance <= 0)
                continue;
            const base = pixel * outputChannels;
            for (let channel = 0; channel < sourceChannels; channel++) {
                const bg = backgroundValue(options.backgrounds, cameraIndex, sourceChannels, channel);
                renderColors[base + channel] += bg * transmittance;
            }
        }
    }
}
function divideExpectedDepth(mode, sourceChannels, outputChannels, renderColors, renderAlphas) {
    const depthChannel = mode === 'ED' ? 0 : sourceChannels;
    const pixelCount = renderAlphas.length;
    for (let pixel = 0; pixel < pixelCount; pixel++) {
        const alpha = Math.max(renderAlphas[pixel], 1e-10);
        renderColors[pixel * outputChannels + depthChannel] /= alpha;
    }
}
function sortedVisibleIndices(projection, cameraIndex) {
    const start = cameraIndex * projection.gaussianCount;
    const indices = [];
    for (let i = 0; i < projection.gaussianCount; i++) {
        if (projection.radii[(start + i) * 2] > 0 && projection.radii[(start + i) * 2 + 1] > 0) {
            indices.push(i);
        }
    }
    indices.sort((a, b) => projection.depths[start + a] - projection.depths[start + b]);
    return indices;
}
function getSourceChannelCount(options) {
    if (options.colors) {
        const channels = options.colorChannels ?? Math.floor(options.colors.length / options.cloud.count);
        validatePositiveInteger(channels, 'colorChannels');
        if (options.colors.length !== options.cloud.count * channels) {
            throw new Error('colors length must equal cloud.count * colorChannels');
        }
        return channels;
    }
    return 3;
}
function getOutputChannelCount(mode, sourceChannels) {
    if (mode === 'D' || mode === 'ED')
        return 1;
    if (mode === 'RGB+D' || mode === 'RGB+ED')
        return sourceChannels + 1;
    return sourceChannels;
}
function usesDepth(mode) {
    return mode === 'D' || mode === 'ED' || mode === 'RGB+D' || mode === 'RGB+ED';
}
function normalizeCameras(viewmats, Ks) {
    const views = splitMatrices(viewmats, 16, 'viewmats');
    const intrinsics = splitMatrices(Ks, 9, 'Ks');
    if (views.length !== intrinsics.length) {
        throw new Error('viewmats and Ks must contain the same number of cameras');
    }
    return views.map((view, index) => ({
        view,
        K: intrinsics[index],
        position: cameraPositionFromView(view),
    }));
}
function splitMatrices(value, size, name) {
    if (Array.isArray(value)) {
        for (const matrix of value) {
            if (matrix.length !== size)
                throw new Error(`${name} matrices must have ${size} values`);
        }
        return value;
    }
    if (value.length % size !== 0)
        throw new Error(`${name} length must be a multiple of ${size}`);
    const matrices = [];
    for (let offset = 0; offset < value.length; offset += size) {
        matrices.push(value.subarray(offset, offset + size));
    }
    return matrices;
}
function quatToMat3Columns(rot, offset) {
    if (!rot || offset + 3 >= rot.length) {
        return [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
        ];
    }
    const qw = rot[offset];
    const qx = rot[offset + 1];
    const qy = rot[offset + 2];
    const qz = rot[offset + 3];
    const normSq = qw * qw + qx * qx + qy * qy + qz * qz;
    if (!(normSq > 1.175494e-38) || !(normSq < 3.402823e+38)) {
        return [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
        ];
    }
    const invNorm = 1 / Math.sqrt(normSq);
    const w = qw * invNorm;
    const x = qx * invNorm;
    const y = qy * invNorm;
    const z = qz * invNorm;
    return [
        [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)],
        [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)],
        [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)],
    ];
}
function transformPoint(m, x, y, z) {
    return [
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    ];
}
function cameraPositionFromView(view) {
    const tx = view[12];
    const ty = view[13];
    const tz = view[14];
    const a00 = view[0], a01 = view[4], a02 = view[8];
    const a10 = view[1], a11 = view[5], a12 = view[9];
    const a20 = view[2], a21 = view[6], a22 = view[10];
    const co00 = a11 * a22 - a12 * a21;
    const co01 = a12 * a20 - a10 * a22;
    const co02 = a10 * a21 - a11 * a20;
    const det = a00 * co00 + a01 * co01 + a02 * co02;
    if (!(Math.abs(det) > 1e-20)) {
        return [
            -(a00 * tx + a10 * ty + a20 * tz),
            -(a01 * tx + a11 * ty + a21 * tz),
            -(a02 * tx + a12 * ty + a22 * tz),
        ];
    }
    const invDet = -1 / det;
    const co10 = a02 * a21 - a01 * a22;
    const co11 = a00 * a22 - a02 * a20;
    const co12 = a01 * a20 - a00 * a21;
    const co20 = a01 * a12 - a02 * a11;
    const co21 = a02 * a10 - a00 * a12;
    const co22 = a00 * a11 - a01 * a10;
    return [
        (co00 * tx + co10 * ty + co20 * tz) * invDet,
        (co01 * tx + co11 * ty + co21 * tz) * invDet,
        (co02 * tx + co12 * ty + co22 * tz) * invDet,
    ];
}
function backgroundValue(backgrounds, cameraIndex, channels, channel) {
    if (backgrounds.length === channels)
        return backgrounds[channel] ?? 0;
    return backgrounds[cameraIndex * channels + channel] ?? 0;
}
function validatePositiveInteger(value, name) {
    if (!Number.isInteger(value) || value <= 0) {
        throw new Error(`${name} must be a positive integer`);
    }
}
function clampInt(value, min, max) {
    return Math.max(min, Math.min(max, value));
}
function quantizeDepthForKey(depth) {
    if (!Number.isFinite(depth))
        return 0xffffffff;
    const clamped = Math.max(0, Math.min(1, depth / 1e6));
    return Math.floor(clamped * 0xffffffff) >>> 0;
}
function identity4() {
    return new Float32Array([
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1,
    ]);
}
function repeatedMatrices(matrix, count) {
    return Array.from({ length: count }, () => matrix);
}
