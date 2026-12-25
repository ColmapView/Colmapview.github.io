/**
 * Produces COLMAP binary fixtures from our real writers, for pycolmap to load.
 *
 * Each scenario writes to tests/pycolmap/fixtures/<name>/sparse/0/{cameras,images,points3D}.bin
 *
 * Run:
 *   npx vite-node tests/pycolmap/generate_fixtures.ts
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  writeCamerasBinary,
  writeImagesBinary,
  writePoints3DBinary,
} from '../../src/parsers/colmapBinaryWriters';
import type { Reconstruction } from '../../src/types/colmap';
import { WasmReconstructionWrapper } from '../../src/reconstruction/wasmReconstruction';
import {
  createSim3dFromEuler,
  transformReconstruction,
} from '../../src/utils/sim3dTransforms';
import { filterReconstructionByImageIds } from '../../src/utils/filterReconstruction';
import {
  buildWasmCameraImageMaps,
  resolveColmapWasmFactory,
} from '../../src/test/builders/wasmFakes';
import { getBicycleFixtureDir, hasSparseBinaryFixture } from '../colmapFixturePaths';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, '..', '..');
const BICYCLE_BIN = getBicycleFixtureDir(ROOT);
const WASM_JS = resolve(ROOT, 'public/wasm/colmap_wasm.js');
const WASM_BIN = resolve(ROOT, 'public/wasm/colmap_wasm.wasm');
const FIXTURES_DIR = resolve(__dirname, 'fixtures');

async function loadWasm(): Promise<WasmReconstructionWrapper> {
  const factory = resolveColmapWasmFactory(await import(pathToFileURL(WASM_JS).href));
  const wasmBinary = readFileSync(WASM_BIN);
  const module = await factory({
    wasmBinary,
    locateFile: (f) => resolve(ROOT, 'public/wasm', f),
  });
  const wrapper = new WasmReconstructionWrapper();
  Reflect.set(wrapper, 'module', module);
  Reflect.set(wrapper, 'reconstruction', new module.Reconstruction());
  return wrapper;
}

function toAB(path: string): ArrayBuffer {
  const bytes = readFileSync(path);
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function writeScenario(
  name: string,
  camBuf: ArrayBuffer,
  imgBuf: ArrayBuffer,
  ptBuf: ArrayBuffer,
): void {
  const dir = resolve(FIXTURES_DIR, name, 'sparse', '0');
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, 'cameras.bin'), Buffer.from(camBuf));
  writeFileSync(resolve(dir, 'images.bin'), Buffer.from(imgBuf));
  writeFileSync(resolve(dir, 'points3D.bin'), Buffer.from(ptBuf));
  console.log(`[fixtures] wrote ${name}`);
}

async function main(): Promise<void> {
  if (!hasSparseBinaryFixture(BICYCLE_BIN)) {
    console.error(`[fixtures] bicycle fixture not found at ${BICYCLE_BIN} — skipping`);
    process.exit(0);
  }
  if (!existsSync(WASM_JS) || !existsSync(WASM_BIN)) {
    console.error('[fixtures] WASM artifacts missing — run `npm run build:wasm` first');
    process.exit(1);
  }

  const wasm = await loadWasm();
  wasm.parseCameras(toAB(resolve(BICYCLE_BIN, 'cameras.bin')));
  wasm.parseImages(toAB(resolve(BICYCLE_BIN, 'images.bin')));
  wasm.parsePoints3D(toAB(resolve(BICYCLE_BIN, 'points3D.bin')));

  // Scenario 1: untransformed — writer uses WASM fallback for 2D
  {
    const { cameras, images } = buildWasmCameraImageMaps(wasm);
    const camBuf = writeCamerasBinary(cameras);
    const imgBuf = writeImagesBinary(images, wasm);
    const ptBuf = writePoints3DBinary(wasm.buildPoints3DMap());
    writeScenario('untransformed', camBuf, imgBuf, ptBuf);
  }

  // Scenario 2: transform baked — simulate applyTransformToData behaviour
  {
    const { cameras, images } = buildWasmCameraImageMaps(wasm);
    const reconstruction: Reconstruction = {
      cameras,
      images,
      imageStats: new Map(),
      connectedImagesIndex: new Map(),
      imageToPoint3DIds: new Map(),
      globalStats: {
        minError: 0, maxError: 0, avgError: 0,
        minTrackLength: 0, maxTrackLength: 0, avgTrackLength: 0,
        totalObservations: 0, totalPoints: 0,
      },
    };
    const eulerParams = {
      scale: 1.5,
      rotationX: 0.1,
      rotationY: 0.7,
      rotationZ: -0.2,
      translationX: 0.3,
      translationY: 0,
      translationZ: 0.1,
    };
    const sim3d = createSim3dFromEuler(eulerParams);
    // Sidecar: record the applied sim3d so Python can reconstruct the expected
    // transformation independently.
    const sidecar = {
      euler: eulerParams,
      sim3d: {
        scale: sim3d.scale,
        rotation_quat_xyzw: [sim3d.rotation.x, sim3d.rotation.y, sim3d.rotation.z, sim3d.rotation.w],
        translation: [sim3d.translation.x, sim3d.translation.y, sim3d.translation.z],
      },
    };
    const transformed = transformReconstruction(sim3d, reconstruction, wasm);
    for (const [imageId, image] of transformed.images) {
      if (image.points2D.length === 0) {
        const points2D = wasm.getImagePoints2DArray(imageId);
        if (points2D.length > 0) {
          transformed.images.set(imageId, { ...image, points2D });
        }
      }
    }
    // WASM wrapper "dropped" after bake
    const camBuf = writeCamerasBinary(transformed.cameras);
    const imgBuf = writeImagesBinary(transformed.images, null);
    const ptBuf = writePoints3DBinary(transformed.points3D!);
    writeScenario('transform_baked', camBuf, imgBuf, ptBuf);
    // Write sidecar alongside the scenario root
    writeFileSync(
      resolve(FIXTURES_DIR, 'transform_baked', 'sim3d.json'),
      JSON.stringify(sidecar, null, 2),
    );
  }

  // Scenario 3: deletions applied — WASM mode (simulates fixed applyDeletionsToData)
  {
    const { cameras, images } = buildWasmCameraImageMaps(wasm);
    const reconstruction: Reconstruction = {
      cameras,
      images,
      imageStats: new Map(),
      connectedImagesIndex: new Map(),
      imageToPoint3DIds: new Map(),
      globalStats: {
        minError: 0, maxError: 0, avgError: 0,
        minTrackLength: 0, maxTrackLength: 0, avgTrackLength: 0,
        totalObservations: 0, totalPoints: 0,
      },
    };
    // Delete every 7th image
    const deleted = new Set<number>();
    let i = 0;
    for (const id of images.keys()) {
      if (i++ % 7 === 0) deleted.add(id);
    }
    const withPoints3D: Reconstruction = { ...reconstruction, points3D: wasm.buildPoints3DMap() };
    const filtered = filterReconstructionByImageIds(withPoints3D, deleted)!;
    const camBuf = writeCamerasBinary(filtered.cameras);
    const imgBuf = writeImagesBinary(filtered.images, wasm);
    const ptBuf = writePoints3DBinary(filtered.points3D!);
    writeScenario('deletions_applied', camBuf, imgBuf, ptBuf);
  }

  // Scenario 4: the pre-fix bug state — images with empty points2D + no wasm.
  // pycolmap should reject this (or at least produce inconsistent data). We
  // ship it so the python test can assert that WE catch the crash.
  {
    const { cameras, images } = buildWasmCameraImageMaps(wasm);
    const camBuf = writeCamerasBinary(cameras);
    const imgBuf = writeImagesBinary(images, null); // no 2D fallback
    const ptBuf = writePoints3DBinary(wasm.buildPoints3DMap());
    writeScenario('bug_empty_points2D', camBuf, imgBuf, ptBuf);
  }

  console.log('[fixtures] done');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
