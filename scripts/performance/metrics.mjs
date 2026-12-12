// Preserve the historical upper-middle median and nearest-rank p95. Each
// caller supplies its own disposable list; never sort the selections in situ.
export function stats(values) {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  return {
    median: values[Math.floor(values.length / 2)], min: values[0], max: values.at(-1),
    p95: values[Math.ceil(values.length * 0.95) - 1],
  };
}

export function runMetrics(rows) {
  const cold = rows.map(row => row.startup.find(entry => entry.cache === 'cold'));
  return {
    sceneReadinessProxyMs: stats(rows.map(row => row.scene.usefulSceneProxyMs)),
    pointPreviewCommitMs: stats(rows.flatMap(row => row.scene.points?.previewCommit?.ms ?? [])),
    pointFullCommitMs: stats(rows.flatMap(row => row.scene.points?.fullCommit?.ms ?? [])),
    pointFullDrawMs: stats(rows.flatMap(row => row.scene.points?.fullDraw.ms ?? [])),
    selectionSchedulingProxyMs: stats(rows.flatMap(row => row.selections)),
    firstSelectionSchedulingProxyMs: stats(rows.map(row => row.selections[0])),
    laterSelectionSchedulingProxyMs: stats(rows.flatMap(row => row.selections.slice(1))),
    loadBlockingMs: stats(rows.map(row => row.scene.longTasks.reduce((sum, task) => sum + Math.max(0, task.duration - 50), 0))),
    loadLongTaskCount: stats(rows.map(row => row.scene.longTasks.length)),
    coarseHeapAtReadinessBytes: stats(rows.flatMap(row => row.scene.heapAtReady ?? [])),
    coldStartupProxyMs: stats(cold.map(entry => entry.readyProxyMs)),
    coldCompressedJsBodyBytes: stats(cold.map(entry => entry.js.reduce((sum, js) => sum + js.compressedBodyBytes, 0))),
  };
}
