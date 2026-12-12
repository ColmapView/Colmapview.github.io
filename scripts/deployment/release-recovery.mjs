import assert from 'node:assert/strict';
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { githubRelease } from './release-github.mjs';
import { productionPages } from './release-pages.mjs';

const manual = 'Manual recovery: compare gh-pages and the canonical Pages deployment with the recovery point. '
  + 'Do not overwrite a later writer. Restore only latest/, index.html, 404.html, share-redirect.js and .nojekyll '
  + 'in a new fast-forward commit. Keep versions, Hub and archive repairs. In Pages → Deployments, roll back only '
  + 'this attempt to the saved successful production ID. Verify both public manifests and HTML. See docs/dual-hosting.md.';

function identity(env) {
  const { DEPLOYMENT_RELEASE: release, DEPLOYMENT_SHA: source, GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt } = env;
  assert.ok(env.GITHUB_REF_TYPE === 'tag' && env.GITHUB_REF_NAME === release && env.GITHUB_SHA === source,
    'Production publication requires the checked-out release tag.');
  assert.match(release, /^v\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/);
  assert.match(source, /^[a-f0-9]{40}$/);
  assert.match(run, /^\d+$/);
  assert.match(attempt, /^\d+$/);
  return { release, source, marker: `${release} viewer-deploy:${run}:${attempt}`, dual: env.CLOUDFLARE_PAGES_ENABLED === 'true' };
}

export async function runRelease(command, { cwd = process.cwd(), env = process.env, fetcher = fetch, delay = setTimeout } = {}) {
  const run = identity(env);
  const file = path.join(env.RUNNER_TEMP, 'viewer-release.json');
  const report = message => {
    console.log(message);
    if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${message}\n\n`);
  };
  const save = state => {
    writeFileSync(`${file}.pending`, JSON.stringify(state), { mode: 0o600, flag: 'wx' });
    renameSync(`${file}.pending`, file);
  };
  // Only the public CDN reads may be stale. An ownership mismatch must stop a write immediately.
  async function waitForPublic(read, name) {
    const deadline = Date.now() + 300_000;
    for (let attempt = 0; ; attempt++) {
      try { await read(); return; }
      catch {
        if (attempt === 59 || Date.now() >= deadline) throw new Error(`Could not verify ${name} on the public host.`);
        await delay(5_000);
      }
    }
  }
  const options = { cwd, env, fetcher, delay, waitForPublic };
  const github = githubRelease(options);
  const pages = () => productionPages(options, run);
  if (command === 'prepare') {
    assert.ok(!existsSync(file), 'Release state already exists.');
    save({ run, github: await github.prepare(run) });
    return true;
  }
  const state = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual(state.run, run, 'Recovery point belongs to a different run or attempt.');
  const git = state.github;
  if (command === 'publish') {
    assert.ok(!run.dual || state.pages, 'Dual-host publication requires a verified production recovery point.');
    github.publish(git);
    return true;
  }
  assert.ok(run.dual && git.previous, 'Pages operations require an enabled dual-host tag.');
  if (command === 'capture') {
    assert.ok(!state.pages, 'Refusing to replace the prior Pages identity.');
    state.pages = await pages().capture();
    github.requireHead(git.base);
    save(state);
    report(`Recovery point for ${run.marker}: gh-pages ${git.base} (viewer ${git.previous.manifest.sourceSha}), `
      + `candidate ${git.deployed}; Pages production ${state.pages.canonical} (viewer ${state.pages.manifest.sourceSha}). `
      + 'If the runner stops before recovery, follow the partial-release procedure in docs/dual-hosting.md.');
    return true;
  }
  assert.ok(state.pages, 'Missing production recovery point.');
  if (command === 'check-custom') {
    await pages().unchanged(state.pages);
    github.requireHead(git.deployed);
    appendFileSync(env.GITHUB_OUTPUT, `marker=${run.marker}\n`);
    return true;
  }
  if (command === 'verify') {
    await pages().verify(state.pages);
    await github.verify(git);
    return true;
  }
  if (command !== 'recover') throw new Error('Unknown release command.');

  // Keep compensations independent. In particular, an inaccessible Pages API must not strand GitHub aliases.
  async function recoverPages() {
    await pages().recover(state.pages, () => save(state));
  }
  const results = await Promise.allSettled([github.recover(git), recoverPages()]);
  const failures = [];
  for (const [index, result] of results.entries()) {
    const host = index === 0 ? 'GitHub aliases' : 'Cloudflare Pages production';
    if (result.status === 'fulfilled') report(`${host}: prior public viewer verified.`);
    else failures.push(`${host}: ${result.reason.message}`);
  }
  if (failures.length) {
    if (results[1].status === 'rejected') {
      report(`Cloudflare Pages production: recovery unverified. Check for pending or late deployments marked ${run.marker} before resuming publication.`);
    }
    report(manual);
    throw new Error(`Incomplete recovery. ${failures.join(' ')}`);
  }
  report('Both prior viewers verified. The release failed; the published version directory was not removed.');
  return false;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const command = process.argv[2];
  try {
    if (!await runRelease(command)) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    if (command === 'recover') console.error(manual);
    process.exitCode = 1;
  }
}
