import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { extraReference } from './references-extra.mjs';

const { profiles } = JSON.parse(readFileSync(new URL('./contracts.json', import.meta.url), 'utf8'));
function profile(path) {
  return structuredClone(profiles.find(p => p.path === path).spec);
}

test('a possible zero indirect count invalidates the occupied-partition scan', () => {
  const spec = profile('vendor/specs/12-modeled.safety.json');
  const { countBuffer, histograms } = spec.bindings;
  const max = countBuffer.range[1];
  histograms.range = [0, max];
  countBuffer.range = [1, max];
  const scan = extraReference(spec, undefined, '12');
  assert.deepEqual(scan.prestate, ['histograms']);
  assert.deepEqual(scan.bindings.histograms.range, [0, max]);
  // With zero active groups, the old histogram need not equal the offsets.
  countBuffer.range = [0, max];
  assert.equal(extraReference(spec, undefined, '12'), null);
});

test('the last cascade keeps its input image; earlier levels must also produce the new image', () => {
  const spec = profile('compute/06-structureColumns.safety.json');
  spec.bindings.frame.values = { width: 1237, height: 822 };
  spec.bindings.stBlur.values = { stage: 2, radius: 6, level: 3 };
  spec.outputs = ['stBase'];
  const last = extraReference(spec, undefined, '06');
  assert.ok(last.prestate.includes('stImage'));
  assert.ok(last.prestate.includes('stBase'));
  assert.deepEqual(Object.keys(last.expressions), ['stBase']);
  assert.ok(last.bindings.stPeak && !last.prestate.includes('stPeak'));

  spec.bindings.stBlur.values.level--;
  assert.equal(extraReference(spec, undefined, '06'), null);
  spec.outputs.push('stImage');
  const earlier = extraReference(spec, undefined, '06');
  assert.deepEqual(Object.keys(earlier.expressions).sort(), ['stBase', 'stImage']);
});

test('offset fix needs the end sentinel without an uncovered suffix', () => {
  const spec = profile('vendor/specs/35-modeled.safety.json');
  const tiles = spec.bindings.params.values[0];
  assert.deepEqual(extraReference(spec, undefined, '35').prestate, ['tileOffsets']);
  for (const elements of [tiles, tiles + 2]) {
    spec.bindings.tileOffsets.elements = elements;
    assert.equal(extraReference(spec, undefined, '35'), null);
  }
});
