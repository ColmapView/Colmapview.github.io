import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runMetrics, stats } from './metrics.mjs';
const dir = resolve('.tmp/performance/runs', process.argv[2]);
const rows = readdirSync(dir).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(resolve(dir, name))));
const { sceneReadinessProxyMs, coarseHeapAtReadinessBytes, ...metrics } = runMetrics(rows);
console.log(JSON.stringify({ repetitions: rows.length, environment: rows[0]?.environment, renderer: rows[0]?.scene.renderer,
  usefulSceneProxyMs: sceneReadinessProxyMs, heapAtReadyBytes: coarseHeapAtReadinessBytes, ...metrics,
  rafIntervalMs: stats(rows.flatMap(r => r.frameIntervals)),
  startup: ['cold', 'warm'].map(cache => ({ cache,
    readyProxyMs: stats(rows.map(r => r.startup.find(s => s.cache === cache).readyProxyMs)),
    jsTransferredBytes: stats(rows.map(r => r.startup.find(s => s.cache === cache).js.reduce((sum, js) => sum + js.transferBytes, 0))),
    jsCompressedBodyBytes: stats(rows.map(r => r.startup.find(s => s.cache === cache).js.reduce((sum, js) => sum + js.compressedBodyBytes, 0))),
  })), unavailable: rows[0]?.unavailable }, null, 2));
