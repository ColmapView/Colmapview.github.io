import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CUSTOM_ORIGIN } from './profiles.mjs';

export function htmlSha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function verifyIndexHtml(bytes, expected) {
  assert.match(expected.indexHtmlSha256, /^[a-f0-9]{64}$/);
  assert.equal(htmlSha256(bytes), expected.indexHtmlSha256, 'Delivered HTML does not match the prepared artifact.');
}

export function verifyPolicyHtml(filename, html) {
  const titles = { 'about.html': 'About ColmapView', 'privacy.html': 'Privacy policy · ColmapView', 'terms.html': 'Terms of use · ColmapView' };
  assert.ok(html.includes(`<title>${titles[filename]}</title>`), `${filename} must serve its policy page, not an SPA fallback.`);
}

/** A recovery point must be a real production viewer, not a preview or a bare SHA claim. */
export function productionManifest(value, profile, sourceSha) {
  const custom = profile === 'custom';
  const googleDrive = { enabled: custom, allowedOrigin: custom ? CUSTOM_ORIGIN : null };
  assert.equal(value.schemaVersion, 1);
  assert.equal(value.profile, profile);
  assert.equal(value.base, custom ? '/' : '/latest/');
  assert.match(value.sourceSha, /^[a-f0-9]{40}$/);
  if (sourceSha) assert.equal(value.sourceSha, sourceSha);
  assert.match(value.version, /^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/);
  // The initial custom origin can have a separately authorized, untagged production build.
  if (!custom || value.release !== '') assert.equal(value.release, `v${value.version}`);
  assert.match(value.indexHtmlSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(value.googleDrive, googleDrive);
  const { schemaVersion, base, version, release, indexHtmlSha256 } = value;
  return { schemaVersion, sourceSha: value.sourceSha, version, release, profile, base, indexHtmlSha256, googleDrive };
}

/** Compare with the trusted local build manifest, rather than trusting a remote SHA claim alone. */
export async function fetchVerifiedArtifact(base, expected, fetcher = fetch) {
  // `verify` only labels requests: GitHub Pages' CDN ignores query strings, so freshness there relies on
  // GitHub's deploy-time purge within the caller's retry window.
  const options = () => ({ redirect: 'error', signal: AbortSignal.timeout(10_000), cache: 'no-store' });
  const response = await fetcher(new URL(`deployment.json?verify=${expected.sourceSha}`, base), options());
  assert.equal(response.status, 200, 'Deployment metadata must be public HTTP 200.');
  const actual = await response.json();
  for (const name of ['schemaVersion', 'sourceSha', 'version', 'release', 'profile', 'base', 'indexHtmlSha256']) {
    assert.equal(actual[name], expected[name], `Public artifact ${name} differs from the prepared build.`);
  }
  assert.deepEqual(actual.googleDrive, expected.googleDrive);
  const labelled = new URL(base);
  labelled.searchParams.set('verify', expected.sourceSha);
  // Also check the exact URL people open, so the browser phase never starts on a stale entry.
  for (const viewer of [labelled, new URL(base)]) {
    const html = await fetcher(viewer, options());
    assert.equal(html.status, 200, 'Viewer HTML must be public HTTP 200.');
    verifyIndexHtml(Buffer.from(await html.arrayBuffer()), expected);
  }
  return actual;
}
