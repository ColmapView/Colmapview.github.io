import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Only the viewer build output is disposable; vendor/gs-toolbox/dist is shipped.
function isGeneratedOutput(path: string): boolean {
  return /^(?:dist|dist-ssr)\//.test(path)
    || /(?:^|\/)(?:\.tmp|coverage|playwright-report|blob-report|test-results|\.playwright-(?:cli|mcp)|playwright\/\.(?:cache|auth))\//.test(path)
    || /(?:^|\/)(?:trace\.zip|playwright-report\.json|junit\.xml|lcov\.info)$/.test(path);
}

describe('tracked viewer outputs', () => {
  it.each([
    ['dist/assets/viewer.js', true],
    ['.tmp/performance/results.json', true],
    ['test-results/gallery/trace.zip', true],
    ['e2e/playwright-report/index.html', true],
    ['reports/junit.xml', true],
    ['vendor/gs-toolbox/dist/index.js', false],
    ['e2e/fixtures/video-frames/vfr.webm', false],
    ['docs/performance-results.md', false],
  ] as const)('classifies %s', (path, generated) => {
    expect(isGeneratedOutput(path)).toBe(generated);
  });

  // A source archive has no index. In a checkout, include forced additions but not local runs.
  it.skipIf(!existsSync('.git'))('keeps generated reports and build outputs out of Git', () => {
    const tracked = execFileSync('git', ['ls-files', '--cached', '-z'], { encoding: 'utf8' });
    expect(tracked.split('\0').filter(isGeneratedOutput)).toEqual([]);
  });
});
