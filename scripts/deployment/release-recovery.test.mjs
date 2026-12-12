import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { htmlSha256 } from './artifact-verification.mjs';
import { CUSTOM_ORIGIN, GITHUB_ORIGIN } from './profiles.mjs';
import { productionPages } from './release-pages.mjs';
import { runRelease } from './release-recovery.mjs';

const source = 'a'.repeat(40);
const release = 'v1.2.3';
const project = 'viewer-production';
const projectId = 'abcdef01-1111-2222-3333-444444444444';
const priorId = '11111111-1111-2222-3333-444444444444';
const nextId = '22222222-1111-2222-3333-444444444444';
const otherId = '33333333-1111-2222-3333-444444444444';
const marker = `${release} viewer-deploy:73:2`;
const subdomain = 'viewer-production-xyz.pages.dev';
const privateValue = 'must-not-appear-in-state-or-diagnostics';

function viewer(profile, version, sha, html) {
  const custom = profile === 'custom';
  return { html, manifest: { schemaVersion: 1, sourceSha: sha, version, release: `v${version}`, profile,
    base: custom ? '/' : '/latest/', indexHtmlSha256: htmlSha256(html),
    googleDrive: { enabled: custom, allowedOrigin: custom ? CUSTOM_ORIGIN : null } } };
}
const oldGithub = viewer('github', '1.0.0', 'b'.repeat(40), 'GitHub previous');
const newGithub = viewer('github', '1.2.3', source, 'GitHub next');
const oldRoot = { 'index.html': 'previous redirect', '404.html': 'previous 404', 'share-redirect.js': 'previous JS' };
const newRoot = { 'index.html': 'next redirect', '404.html': 'next 404', 'share-redirect.js': 'next JS' };
// The previous successful deployment is the SAME commit from a prior attempt. Source SHA alone cannot identify ownership.
const oldCustom = viewer('custom', '1.2.3', source, 'custom previous');
const newCustom = viewer('custom', '1.2.3', source, 'custom next');

function build(id, message) {
  return { id, project_id: projectId, project_name: project, environment: 'production',
    url: `https://${id.slice(0, 8)}.${subdomain}`, latest_stage: { name: 'deploy', status: 'success' },
    deployment_trigger: { metadata: { branch: 'main', commit_hash: source, commit_message: message } },
    env_vars: { confidential: { value: privateValue } } };
}

/** In-memory Pages control plane and public CDNs. Neither real credentials nor network access are used. */
function hosts(t) {
  mkdirSync('.tmp', { recursive: true });
  const cwd = mkdtempSync(path.resolve('.tmp/release test-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const put = (file, data) => {
    const target = path.join(cwd, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, typeof data === 'string' ? data : JSON.stringify(data));
  };
  const env = {
    RUNNER_TEMP: path.join(cwd, 'runner'), GITHUB_OUTPUT: path.join(cwd, 'output'), GITHUB_STEP_SUMMARY: path.join(cwd, 'summary'),
    GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: release, GITHUB_SHA: source, GITHUB_RUN_ID: '73', GITHUB_RUN_ATTEMPT: '2',
    DEPLOYMENT_SHA: source, DEPLOYMENT_RELEASE: release, CLOUDFLARE_PAGES_ENABLED: 'true', CLOUDFLARE_ACCOUNT_ID: '0'.repeat(32),
    CLOUDFLARE_PAGES_PROJECT: project, CLOUDFLARE_API_TOKEN: 'offline-fixture', UPLOAD_OUTCOME: 'skipped',
  };
  mkdirSync(env.RUNNER_TEMP);
  const apiPath = `/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/pages/projects/${project}`;
  const domain = { name: new URL(CUSTOM_ORIGIN).hostname, status: 'active' };
  const config = { name: project, id: projectId, production_branch: 'main', subdomain, domains: [domain.name],
    canonical_deployment: { id: priorId }, deployment_configs: { production: { env_vars: { hidden: privateValue } } } };
  const history = [build(priorId, `${release} viewer-deploy:73:1`)];
  const controls = { github: oldGithub, root: oldRoot, prior: structuredClone(oldCustom), customHtml: null, posts: [], calls: 0,
    tick: 0, onDelay: null, onRollback: null, unavailable: false };
  const requestErrors = [];
  t.after(() => assert.deepEqual(requestErrors, [], 'All API requests must be authenticated, public reads anonymous and redirects forbidden.'));
  const response = result => Response.json({ success: true, result });
  const fetcher = async (url, options) => {
    const { origin, pathname, search } = new URL(url);
    const auth = new Headers(options.headers).get('authorization');
    const api = origin === 'https://api.cloudflare.com';
    if (options.redirect !== 'error' || auth !== (api ? 'Bearer offline-fixture' : null)) requestErrors.push(pathname);
    if (api) {
      controls.calls++;
      if (controls.unavailable) throw new Error(privateValue);
      if (!pathname.startsWith(apiPath)) throw new Error('Wrong project.');
      const resource = pathname.slice(apiPath.length);
      if (options.method === 'POST') {
        controls.posts.push(resource);
        assert.equal(resource, `/deployments/${priorId}/rollback`);
        assert.deepEqual(JSON.parse(options.body), {});
        if (controls.onRollback) return controls.onRollback();
        config.canonical_deployment.id = priorId;
        return response(history.find(item => item.id === priorId));
      }
      if (!resource) return response(config);
      if (resource === `/domains/${domain.name}`) return response(domain);
      if (resource === '/deployments' && search === '?env=production') return response(history);
      const item = history.find(item => resource === `/deployments/${item.id}`);
      if (item) return response(item);
      return Response.json({ success: false, errors: [privateValue] }, { status: 404 });
    }
    if (origin === GITHUB_ORIGIN) {
      if (pathname === '/latest/deployment.json') return Response.json(controls.github.manifest);
      if (pathname === '/latest/') return new Response(controls.github.html);
      return new Response(controls.root[pathname === '/' ? 'index.html' : pathname.slice(1)]);
    }
    const current = origin === CUSTOM_ORIGIN ? config.canonical_deployment.id : history.find(item => item.url === origin)?.id;
    assert.ok(current, 'Unexpected public origin.');
    const artifact = current === priorId ? controls.prior : newCustom;
    if (pathname === '/deployment.json') return Response.json(artifact.manifest);
    assert.equal(pathname, '/');
    return new Response(origin === CUSTOM_ORIGIN && controls.customHtml !== null ? controls.customHtml : artifact.html);
  };
  const options = { env, cwd, fetcher, delay: async () => controls.onDelay?.(++controls.tick), waitForPublic: read => read() };
  const pages = productionPages(options, { source, marker, release });
  const receipt = (id = nextId) => put('runner/wrangler-release.ndjson', { type: 'pages-deploy-detailed', pages_project: project,
    environment: 'production', deployment_id: id, deployment_trigger: { metadata: { commit_hash: source } } });
  const deploy = (id = nextId, message = marker) => {
    history.unshift(build(id, message));
    config.canonical_deployment.id = id;
    env.UPLOAD_OUTCOME = 'success';
  };
  return { cwd, env, put, controls, config, domain, history, pages, receipt, deploy, run: command => runRelease(command, options) };
}

/** A local origin whose gh-pages is not checked out. Git mutations stay entirely in this disposable repository. */
function repository(t) {
  const fixture = hosts(t);
  const { cwd, env, put } = fixture;
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Release test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgSign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();
  git('init', '-b', 'runner-source', '--object-format=sha1');
  git('config', 'core.autocrlf', 'false');
  git('config', 'commit.gpgSign', 'false');
  for (const [name, data] of Object.entries(oldRoot)) put(name, data);
  put('latest/index.html', oldGithub.html);
  put('latest/deployment.json', oldGithub.manifest);
  put('latest/assets/old.js', 'existing chunk');
  put('hub/index.html', 'existing Hub');
  put('hub/datasets/index.html', 'retired compatibility route');
  put('v0.1.0/index.html', 'legacy tracking');
  put('v0.1.0/assets/viewer.js', 'archived viewer');
  put('dev/index.html', 'development');
  put('unrelated.txt', 'operator file');
  git('add', '--force', '.');
  git('commit', '-m', 'Prior publication');
  git('branch', 'gh-pages');
  git('remote', 'add', 'origin', cwd);
  const snapshot = () => {
    git('fetch', '--no-tags', '--depth=1', 'origin', 'refs/heads/gh-pages');
    env.ARCHIVE_SHA = git('rev-parse', 'FETCH_HEAD');
  };
  snapshot();
  const folder = '.tmp/deployment';
  for (const [name, data] of Object.entries(newRoot)) put(`${folder}/root/${name}`, data);
  put(`${folder}/root/.nojekyll`, '');
  put(`${folder}/root/hub/index.html`, 'existing Hub');
  put(`${folder}/root/v0.1.0/index.html`, 'privacy patch');
  put(`${folder}/root/v0.1.0/fonts/OFL.txt`, 'font license');
  put(`${folder}/github/index.html`, newGithub.html);
  put(`${folder}/github/deployment.json`, newGithub.manifest);
  put(`${folder}/github/assets/new.js`, 'latest viewer');
  put(`${folder}/version/index.html`, 'immutable version');
  put(`${folder}/version/assets/viewer.js`, 'versioned viewer');
  put(`${folder}/custom/deployment.json`, newCustom.manifest);
  return { ...fixture, git, snapshot, head: () => git('rev-parse', 'gh-pages'), show: file => git('show', `gh-pages:${file}`) };
}

test('a skipped upload permits verified recovery of GitHub aliases while keeping versions, Hub and archive repairs', async t => {
  const { env, run, head, git, show, cwd, controls } = repository(t);
  const before = head();
  controls.root = newRoot;
  await assert.rejects(run('prepare'), /root routing changed/);
  controls.root = oldRoot;
  await run('prepare');
  await assert.rejects(run('publish'), /verified production recovery point/);
  await run('capture');
  assert.doesNotMatch(readFileSync(path.join(cwd, 'runner/viewer-release.json'), 'utf8') + readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'),
    /must-not-appear|offline-fixture|env_vars/);
  await run('publish');
  const deployed = head();
  assert.equal(show('latest/index.html'), newGithub.html);
  assert.equal(show('404.html'), newRoot['404.html']);
  assert.equal(show('latest/assets/old.js'), 'existing chunk');
  controls.github = newGithub; // CDN still has the failed release on the first recovery read.
  controls.onDelay = () => { controls.github = oldGithub; };
  controls.unavailable = true;
  await assert.rejects(run('recover'), /Cloudflare Pages production: Pages GET unavailable/);
  controls.unavailable = false;
  const restored = head();
  assert.equal(git('rev-parse', 'gh-pages^'), deployed);
  assert.equal(git('rev-parse', 'gh-pages^^'), before);
  assert.equal(git('diff', '--name-only', before, restored, '--', 'latest', ...Object.keys(oldRoot), '.nojekyll', 'hub', 'dev', 'unrelated.txt'), '');
  assert.equal(show(`${release}/index.html`), 'immutable version');
  assert.equal(show(`${release}/assets/viewer.js`), 'versioned viewer');
  assert.equal(show('v0.1.0/index.html'), 'privacy patch');
  assert.equal(show('v0.1.0/assets/viewer.js'), 'archived viewer');
  assert.equal(show('v0.1.0/fonts/OFL.txt'), 'font license');
  controls.onDelay = () => assert.fail('an explicitly skipped upload does not need to appear in Pages history');
  assert.equal(await run('recover'), false);
  assert.match(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'), /Both prior viewers verified/);
  assert.equal(head(), restored);
  assert.deepEqual(controls.posts, []);
});

test('an upload still invisible after polling requires manual reconciliation but does not strand GitHub aliases', async t => {
  const { env, run, controls, history, config, show, head } = repository(t);
  await run('prepare');
  await run('capture');
  await run('publish');
  await run('check-custom');
  env.UPLOAD_OUTCOME = 'failure'; // No Wrangler receipt and no visible change to either Pages pointer.
  await assert.rejects(run('recover'), /Incomplete recovery.*upload outcome indeterminate/);
  assert.deepEqual(controls.posts, []);
  assert.equal(show('latest/index.html'), oldGithub.html);
  assert.equal(show(`${release}/index.html`), 'immutable version');
  const restored = head();
  const summary = readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8');
  assert.match(summary, /GitHub aliases: prior public viewer verified/);
  assert.ok(summary.includes(`pending or late deployments marked ${marker}`));
  assert.match(summary, /Manual recovery:/);
  assert.doesNotMatch(summary, /Cloudflare Pages production: prior public viewer verified|Both prior viewers verified/);

  // Only after the failed attempt becomes visible and canonical can recovery authorize a rollback.
  history.unshift(build(nextId, marker));
  config.canonical_deployment.id = nextId;
  assert.equal(await run('recover'), false);
  assert.deepEqual(controls.posts, [`/deployments/${priorId}/rollback`]);
  assert.equal(config.canonical_deployment.id, priorId);
  assert.equal(head(), restored);
});

test('a live failure after both uploads rolls back a same-SHA rerun exactly once, leaving the run failed', async t => {
  const { env, run, deploy, receipt, config, controls, show, head } = repository(t);
  await run('prepare');
  await run('capture');
  await run('publish');
  await run('check-custom');
  deploy(nextId, readFileSync(env.GITHUB_OUTPUT, 'utf8').trim().slice('marker='.length));
  receipt();
  controls.github = newGithub;
  controls.root = newRoot;
  assert.equal(await run('verify'), true);
  controls.customHtml = 'fresh metadata but corrupt public HTML';
  await assert.rejects(run('verify'), /Delivered HTML/);
  controls.github = oldGithub;
  controls.root = oldRoot;
  controls.onDelay = () => { controls.customHtml = null; };
  assert.equal(await run('recover'), false);
  const recovered = head();
  assert.equal(config.canonical_deployment.id, priorId);
  assert.equal(show('latest/index.html'), oldGithub.html);
  assert.equal(await run('recover'), false);
  assert.equal(head(), recovered);
  assert.deepEqual(controls.posts, [`/deployments/${priorId}/rollback`]);
});

test('lost upload and rollback responses wait for queued production and pointer propagation without replaying POST', async t => {
  const { pages, env, history, config, controls } = hosts(t);
  const prior = await pages.capture();
  env.UPLOAD_OUTCOME = 'failure'; // no Wrangler output file: the POST reached Pages but its reply was lost
  controls.onDelay = tick => {
    if (tick === 1) history.unshift({ ...build(nextId, marker), latest_stage: { name: 'queued', status: 'active' } });
    if (tick === 2) history[0].latest_stage = { name: 'deploy', status: 'success' };
    if (tick === 3) config.canonical_deployment.id = nextId;
    if (tick === 4) config.canonical_deployment.id = priorId;
  };
  controls.onRollback = () => { throw new Error('rollback response lost'); };
  let saved;
  await pages.recover(prior, () => { saved = structuredClone(prior); });
  assert.equal(config.canonical_deployment.id, priorId);
  await pages.recover(saved, () => assert.fail('must not schedule another rollback'));
  assert.deepEqual(controls.posts, [`/deployments/${priorId}/rollback`]);
});

test('a rejected rollback is not reported as recovered or blindly retried', async t => {
  const { pages, controls, config, deploy } = hosts(t);
  const saved = await pages.capture();
  deploy();
  controls.onRollback = () => Response.json({ success: false, errors: [privateValue] }, { status: 403 });
  let journal;
  await assert.rejects(pages.recover(saved, () => { journal = structuredClone(saved); }), /did not restore the prior deployment/);
  await assert.rejects(pages.recover(journal, () => assert.fail('ambiguous mutation must not be replayed')), /did not restore the prior deployment/);
  assert.equal(config.canonical_deployment.id, nextId);
  assert.deepEqual(controls.posts, [`/deployments/${priorId}/rollback`]);
});

test('intervening GitHub edits cannot be erased; the independently owned custom deployment is still recovered', async t => {
  const { run, git, head, put, deploy, receipt, show, config, env } = repository(t);
  await run('prepare');
  await run('capture');
  await run('publish');
  await run('check-custom');
  deploy();
  receipt();
  git('switch', 'gh-pages');
  put('latest/index.html', 'later operator change');
  git('add', 'latest/index.html');
  git('commit', '-m', 'Independent manual repair');
  const later = head();
  await assert.rejects(run('publish'), /gh-pages changed outside/);
  await assert.rejects(run('recover'), /gh-pages no longer belongs/);
  assert.equal(head(), later);
  assert.equal(show('latest/index.html'), 'later operator change');
  assert.equal(config.canonical_deployment.id, priorId);
  assert.match(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'), /Manual recovery:.*Do not overwrite a later writer/);
});

test('GitHub-only tags never consult Pages or overwrite a previously published version', async t => {
  const { env, run, put, controls, snapshot, show, head } = repository(t);
  env.CLOUDFLARE_PAGES_ENABLED = 'false';
  delete env.CLOUDFLARE_API_TOKEN;
  await run('prepare');
  await assert.rejects(run('capture'), /enabled dual-host tag/);
  await run('publish');
  const released = head();
  snapshot();
  env.RUNNER_TEMP = path.join(env.RUNNER_TEMP, 'rerun');
  mkdirSync(env.RUNNER_TEMP);
  put('.tmp/deployment/version/index.html', 'different release contents');
  await assert.rejects(run('prepare'), /Refusing to replace an existing/);
  assert.equal(head(), released);
  assert.equal(show(`${release}/index.html`), 'immutable version');
  assert.equal(controls.calls, 0);
  env.GITHUB_REF_TYPE = 'branch';
  await assert.rejects(run('recover'), /release tag/);
});

test('a missing or unverified production baseline is rejected without writing or disclosing control-plane data', async t => {
  for (const breakReadiness of [
    f => { f.config.canonical_deployment = null; }, f => { f.config.production_branch = 'preview'; },
    f => { f.domain.status = 'pending'; }, f => { f.history[0].latest_stage.status = 'active'; },
    f => { f.history[0].environment = 'preview'; }, f => { f.history[0].url = 'https://attacker.invalid/'; },
    f => { f.controls.prior.manifest.sourceSha = 'd'.repeat(40); }, f => { f.controls.customHtml = 'stale'; },
    f => { f.controls.unavailable = true; },
  ]) {
    const fixture = hosts(t);
    breakReadiness(fixture);
    await assert.rejects(fixture.pages.capture(), error => !String(error).includes(privateValue));
    assert.deepEqual(fixture.controls.posts, []);
  }
});

test('same-SHA later attempts, mismatched receipts and unresolved uploads never authorize rollback', async t => {
  for (const intervene of [
    f => { f.history[0].deployment_trigger.metadata.commit_message = `${release} viewer-deploy:73:3`; },
    f => f.receipt(otherId),
    f => f.deploy(otherId, 'another operator'),
    f => { f.config.canonical_deployment.id = priorId; f.history[0].latest_stage.status = 'active'; },
  ]) {
    const fixture = hosts(t);
    const point = await fixture.pages.capture();
    fixture.deploy();
    intervene(fixture);
    const current = fixture.config.canonical_deployment.id;
    await assert.rejects(fixture.pages.unchanged(point), /changed/);
    await assert.rejects(fixture.pages.recover(point, () => assert.fail('no attempt owns this deployment')),
      /outside this release|does not belong|did not settle/);
    assert.equal(fixture.config.canonical_deployment.id, current);
    assert.deepEqual(fixture.controls.posts, []);
  }
});
