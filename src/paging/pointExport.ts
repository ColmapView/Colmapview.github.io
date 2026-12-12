import { writeCamerasBinary, writeFramesBinary, writeRigsBinary } from '../parsers/colmapBinaryWriters';
import { writePlyHeader } from '../parsers/colmapPlyWriter';
import { pointsTextHeader, writeCamerasText, writeFramesText, writeRigsText } from '../parsers/colmapTextWriters';
import { formatDouble } from '../parsers/colmapWriterUtils';
import { discardExportFiles, stageExport } from '../parsers/exportStorage';
import { assertObservationIntegrity, unavailableObservationIntegrity } from '../parsers/observationIntegrity';
import { createSim3dFromEuler, transformReconstruction } from '../utils/sim3dTransforms';
import type { ReconstructionExportFiles, ReconstructionExportPayload } from '../wasm/reconstructionProtocol';
import { imageChunks } from './imageExport';
import { metadataOutput } from './metadataExport';
import { isNormalizedInput } from './normalizeInputs';
import type { PagedModel } from './pagedReconstruction';
import { pointBatches, type PointBatch } from './pointFile';
import { createPointTransform } from './pointTransform';

const encoder = new TextEncoder();
const TEXT_BLOCK = 256 * 1024;

function binaryPoints(batch: PointBatch): Uint8Array {
  const bytes = new Uint8Array(51 * batch.count + 8 * batch.imageIds.length);
  const view = new DataView(bytes.buffer);
  let pos = 0;
  for (let i = 0; i < batch.count; i++) {
    view.setBigUint64(pos, batch.ids[i], true);
    for (let j = 0; j < 3; j++) {
      view.setFloat64(pos + 8 + 8 * j, batch.xyz[3 * i + j], true);
      bytes[pos + 32 + j] = batch.rgb[3 * i + j];
    }
    view.setFloat64(pos + 35, batch.errors[i], true);
    const end = batch.offsets[i + 1];
    view.setBigUint64(pos + 43, BigInt(end - batch.offsets[i]), true);
    pos += 51;
    for (let j = batch.offsets[i]; j < end; j++) {
      view.setUint32(pos, batch.imageIds[j], true);
      view.setUint32(pos + 4, batch.featureIds[j], true);
      pos += 8;
    }
  }
  return bytes;
}

async function* pointChunks(model: PagedModel, payload: ReconstructionExportPayload): AsyncGenerator<Uint8Array> {
  const transform = createPointTransform(payload.transform ? [...model.transforms, payload.transform] : model.transforms);
  const ply = payload.format === 'ply';
  let text = '';
  if (payload.format === 'binary') {
    const header = new Uint8Array(8);
    new DataView(header.buffer).setBigUint64(0, BigInt(model.count), true);
    yield header;
  } else text = ply ? writePlyHeader(model.count) : pointsTextHeader(model.count, model.data.globalStats.totalObservations) + '\n';

  for await (const batch of pointBatches(model.file, model.deleted, model.signal)) {
    const { xyz, rgb, ids, errors, offsets, imageIds, featureIds } = batch;
    transform(xyz);
    if (payload.format === 'binary') {
      yield binaryPoints(batch);
      continue;
    }
    for (let i = 0; i < batch.count; i++) {
      const p = i * 3;
      if (ply) text += `${xyz[p]} ${xyz[p + 1]} ${xyz[p + 2]}`;
      else text += `${ids[i]} ${formatDouble(xyz[p])} ${formatDouble(xyz[p + 1])} ${formatDouble(xyz[p + 2])}`;
      text += ` ${rgb[p]} ${rgb[p + 1]} ${rgb[p + 2]}`;
      if (!ply) {
        text += ` ${formatDouble(errors[i])}`;
        for (let j = offsets[i]; j < offsets[i + 1]; j++) {
          text += ` ${imageIds[j]} ${featureIds[j]}`;
          if (text.length >= TEXT_BLOCK) { yield encoder.encode(text); text = ''; }
        }
      }
      text += '\n';
      if (text.length >= TEXT_BLOCK) { yield encoder.encode(text); text = ''; }
    }
  }
  if (text) yield encoder.encode(text);
}

/** Only committed results escape the worker. A failed second file invalidates the whole export. */
export async function exportPagedModel(model: PagedModel, payload: ReconstructionExportPayload): Promise<ReconstructionExportFiles> {
  const { signal } = model;
  signal.throwIfAborted();
  const files: ReconstructionExportFiles = {};
  const stage = async (input: Uint8Array | File | Generator<Uint8Array> | AsyncGenerator<Uint8Array>) => {
    signal.throwIfAborted();
    // A TextEncoder from another realm can produce views which fail instanceof.
    if (ArrayBuffer.isView(input)) return input;
    // Native inputs already have an owner. Normalized scratch files disappear with
    // the model and need independent backing for downloads and publication retries.
    if ('size' in input && !isNormalizedInput(input)) return input;
    const output = await stageExport(signal, async (writable, exportSignal) => {
      if ('size' in input) return input.stream().pipeTo(writable, { signal: exportSignal });
      const writer = writable.getWriter();
      try {
        for await (const chunk of input) {
          exportSignal.throwIfAborted();
          await writer.write(chunk);
        }
        await writer.close();
      } finally { writer.releaseLock(); }
    }, { memoryLimit: 16 * 1024 * 1024, minimumBytes: 'size' in input ? input.size : undefined });
    return output.blob;
  };
  try {
    if (payload.format === 'ply') {
      files['points.ply'] = await stage(pointChunks(model, payload));
      signal.throwIfAborted();
      return files;
    }
    assertObservationIntegrity(model.data.observationIntegrity ?? unavailableObservationIntegrity('No integrity check has completed.'));
    const binary = payload.format === 'binary';
    const extension = binary ? 'bin' : 'txt';
    const data = payload.transform ? transformReconstruction(createSim3dFromEuler(payload.transform), model.data) : model.data;
    const unchanged = binary && !model.deleted.size && !model.transforms.length && !payload.transform;
    let reuseImages = unchanged && !model.cameraOnly && !model.completeTracks;
    if (reuseImages && payload.imageNames) {
      for (const [id, name] of payload.imageNames) {
        if (data.images.get(id)?.name !== name) { reuseImages = false; break; }
      }
    }
    files[`cameras.${extension}`] = await stage(metadataOutput(data.cameras, binary ? writeCamerasBinary : writeCamerasText));
    files[`images.${extension}`] = await stage(reuseImages ? model.imagesFile : imageChunks(model, data, binary, payload.imageNames));
    files[`points3D.${extension}`] = await stage(unchanged ? model.file : pointChunks(model, payload));
    const { rigs, frames } = data.rigData ?? {};
    if (rigs?.size) files[`rigs.${extension}`] = await stage(metadataOutput(rigs, binary ? writeRigsBinary : writeRigsText, rig => rig.sensors.length));
    if (frames?.size) files[`frames.${extension}`] = await stage(metadataOutput(frames, binary ? writeFramesBinary : writeFramesText, frame => frame.dataIds.length));
    signal.throwIfAborted();
    return files;
  } catch (error) {
    await discardExportFiles(files);
    throw error;
  }
}
